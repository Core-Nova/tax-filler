package bg.taxfiller.work.service

import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.records.DuplicateRecordException
import bg.taxfiller.records.Transition
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.work.event.JobFacts
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.JobOnHoldException
import bg.taxfiller.work.model.RecordChange
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.StoredChecklist
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TransitionContext
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.model.WorkDenyReasons
import bg.taxfiller.work.model.WorkPermissions
import bg.taxfiller.work.repository.BillingHolds
import bg.taxfiller.work.repository.ChecklistStore
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.format.DateTimeParseException
import java.util.UUID

/**
 * Where a job's dependants live: its tasks, requests and approvals (records), its checklist and the approval link, and
 * the holds overdue invoices put on client groups' new work.
 */
data class JobDependants(
    val store: RecordStore,
    val checklists: ChecklistStore,
    val approvals: ApprovalLinks,
    val holds: BillingHolds,
    /** AF60: the "return filed" notice to the client's contacts ([ReturnFiledNotice.NONE]: none). */
    val filed: ReturnFiledNotice = ReturnFiledNotice.NONE,
    /** AF33: who may mark a job filed ([FilerCheck.NONE]: `job.file` alone). */
    val filers: FilerCheck = FilerCheck.NONE,
)

/**
 * Jobs: of a client group the caller may write (`job.write`, a hidden restricted client is 400 `not_found` on
 * `clientId`); client and entity never change; the reviewer is never the preparer (403 `reviewer_must_differ`), who
 * cannot change from review on (400 `immutable`) until the job is sent back; a fee and a money budget (`budgetAmount`, above zero) are in the currency of the period's
 * year (`wrong_currency`); one job per engagement and period (409 `duplicate`).
 * `toreview` may name the reviewer and makes the sender the preparer when none is named, `sendback` keeps its comment
 * as the history line's note, `file` stores the NRA entry number and time and, with `firm.filer_check` on, needs a member the authorities register
 * lets file for the job's entity ([FilerCheck], 403 `filer_not_authorised`). A new job gets an empty checklist. A move to
 * client_approval opens a client approval unless one is already waiting. Every move announces `work.job.status_changed.v1`, every change of preparer or reviewer
 * `work.job.assigned.v1`, a new job and every change of its due date or budget `work.job.planned.v1` (AX12). A job with tasks, requests, approvals or time entries is not deleted (`has_tasks`,
 * `has_requests`, `has_approvals`, `has_time_entries`).
 */
class JobRules(
    private val clients: ClientReferences,
    private val dependants: JobDependants,
    private val events: WorkEventRecorder,
    /** The currency of a period's year (CY06): configured from the country's packs, never decided in code. */
    private val currencies: CurrencyCalendar,
) : RecordRules {
    override val type = JobKind.type

    private val store = dependants.store

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data
        val clientId = uuidIn(data, RecordRules.CLIENT_ID) ?: throw ValidationFailedException(RecordRules.CLIENT_ID, "required")
        clients.requireSameClient(draft.before, clientId)
        if (draft.before != null && data.path(ENTITY_ID) != draft.before.data.path(ENTITY_ID)) {
            throw ValidationFailedException(ENTITY_ID, "immutable")
        }
        clients.requireClient(draft.caller, clientId, WorkPermissions.JOB_WRITE)
        val preparer = data.path(JobKind.PREPARER_ID).asText("")
        if (preparer.isNotEmpty() && preparer == data.path(JobKind.REVIEWER_ID).asText("")) {
            throw ForbiddenException(WorkDenyReasons.REVIEWER_MUST_DIFFER)
        }
        AuthorRules.requireSame(draft, JobKind.PREPARER_ID, setOf(JobKind.WAITING, JobKind.IN_PROGRESS))
        requireFeeCurrency(data, FEE)
        requireFeeCurrency(data, BUDGET_AMOUNT)
        requirePositiveBudget(data)
        requireOnePerEngagement(draft)
        if (draft.before == null && dependants.holds.held(draft.caller.firmId, clientId)) data.put(JobKind.BILLING_HOLD, true)
        return data
    }

    override fun moving(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): ObjectNode {
        val data = context.record.data.deepCopy()
        if (move.to == JobKind.IN_PROGRESS && context.record.status == JobKind.WAITING && !data.path(JobKind.HOLDS).isEmpty) {
            throw JobOnHoldException()
        }
        when (move.to) {
            JobKind.REVIEW -> {
                inputUuid(context, JobKind.REVIEWER_ID)?.let { data.put(JobKind.REVIEWER_ID, it.toString()) }
                if (context.record.status == JobKind.IN_PROGRESS) AuthorRules.nameSender(context, data, JobKind.PREPARER_ID)
            }
            JobKind.FILED -> {
                dependants.filers.requireMayFile(context)
                data.put(JobKind.NRA_NUMBER, nraNumber(context))
                data.put(JobKind.FILED_AT, filedAt(context).toString())
            }
        }
        comment(context)
        return data
    }

    override fun moveNote(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): String? = AuthorRules.noSecondReviewer(context, move, JobKind.PREPARER_ID, APPROVALS) ?: comment(context)

    override fun saved(change: RecordChange) {
        val before = change.before
        val after = change.after ?: return
        if (before == null) {
            dependants.checklists.save(store.rows.toRow(StoredChecklist(after.id, after.firmId, 1, emptyList(), after.createdAt)))
        }
        if (before != null && before.status != after.status) {
            events.jobStatusChanged(change.caller.eventActorId, facts(after), before.status, after.status)
            if (after.status == JobKind.CLIENT_APPROVAL && !dependants.approvals.waiting(after.firmId, after.id)) {
                dependants.approvals.openFor(change.caller, after)
            }
            if (after.status == JobKind.FILED) dependants.filed.filed(change.caller, after)
        }
        val members = membersOf(after)
        if (members.isNotEmpty() && (before == null || membersOf(before) != members)) {
            events.jobAssigned(change.caller.eventActorId, facts(after), newlyAssigned(change, members))
        }
        if (before == null || PLANNED.any { before.data.path(it) != after.data.path(it) }) {
            events.jobPlanned(change.caller.eventActorId, facts(after))
        }
    }

    override fun deleteBlocker(record: StoredRecord): String? =
        DEPENDANTS.entries
            .firstOrNull { (table, _) ->
                store.reader.withField(table, record.firmId, JOB_ID, record.id.toString()).isNotEmpty()
            }?.value

    private fun requirePositiveBudget(data: ObjectNode) {
        val amount =
            data
                .path(BUDGET_AMOUNT)
                .path("amount")
                .asText("")
                .toBigDecimalOrNull() ?: return
        if (amount.signum() <= 0) throw ValidationFailedException("$BUDGET_AMOUNT.amount", "invalid")
    }

    private fun requireFeeCurrency(
        data: ObjectNode,
        field: String,
    ) {
        val fee = data.path(field)
        val year =
            data
                .path(PERIOD)
                .asText("")
                .take(YEAR_DIGITS)
                .toIntOrNull()
        if (!fee.isObject || year == null) return
        if (fee.path(CURRENCY).asText() != currencies.currencyOf(year)) {
            throw ValidationFailedException("$field.$CURRENCY", "wrong_currency")
        }
    }

    private fun requireOnePerEngagement(draft: Draft) {
        val engagement =
            draft.data
                .path(ENGAGEMENT_ID)
                .takeIf { it.isTextual }
                ?.asText() ?: return
        val period = draft.data.path(PERIOD).asText("")
        val taken =
            store.reader
                .withField(RecordTables.JOB, draft.caller.firmId, ENGAGEMENT_ID, engagement)
                .any {
                    it.id != draft.id &&
                        store.rows
                            .toModel(it)
                            .data
                            .path(PERIOD)
                            .asText("") == period
                }
        if (taken) throw DuplicateRecordException()
    }

    private fun facts(job: StoredRecord): JobFacts =
        JobFacts(
            job.firmId,
            job.id,
            job.clientId!!,
            membersOf(job),
            job.status,
            textOf(job, JobKind.PREPARER_ID),
            textOf(job, JobKind.REVIEWER_ID),
            textOf(job, DUE)?.let { runCatching { LocalDate.parse(it) }.getOrNull() },
            job.data
                .path(BUDGET_HOURS)
                .takeIf { it.isNumber }
                ?.decimalValue(),
            uuidIn(job.data, JobKind.CASE_ID),
        )

    private fun textOf(
        job: StoredRecord,
        field: String,
    ): String? =
        job.data
            .path(field)
            .asText("")
            .ifBlank { null }

    /** Who was put on the job by this change; nobody for a job the system makes ahead (the recurring schedule). */
    private fun newlyAssigned(
        change: RecordChange,
        members: List<String>,
    ): List<String> {
        val before = change.before
        if (before == null && change.caller.eventActorId == null) return emptyList()
        return members - before?.let(::membersOf).orEmpty().toSet()
    }

    private fun membersOf(job: StoredRecord): List<String> =
        listOf(job.data.path(JobKind.PREPARER_ID).asText(""), job.data.path(JobKind.REVIEWER_ID).asText(""))
            .filter { it.isNotBlank() }
            .distinct()

    private fun inputUuid(
        context: TransitionContext,
        field: String,
    ): UUID? {
        val value = context.input[field] ?: return null
        return (value as? String)?.let { runCatching { UUID.fromString(it) }.getOrNull() }
            ?: throw ValidationFailedException("$INPUT.$field", "invalid")
    }

    private fun nraNumber(context: TransitionContext): String {
        val value = (context.input[JobKind.NRA_NUMBER] as? String)?.trim()
        if (value.isNullOrEmpty()) throw ValidationFailedException("$INPUT.${JobKind.NRA_NUMBER}", "required")
        if (value.length > MAX_NRA_NUMBER) throw ValidationFailedException("$INPUT.${JobKind.NRA_NUMBER}", "too_long")
        return value
    }

    private fun filedAt(context: TransitionContext): Instant {
        val value = context.input[JobKind.FILED_AT] as? String ?: throw ValidationFailedException("$INPUT.${JobKind.FILED_AT}", "required")
        return try {
            OffsetDateTime.parse(value).toInstant()
        } catch (_: DateTimeParseException) {
            throw ValidationFailedException("$INPUT.${JobKind.FILED_AT}", "invalid")
        }
    }

    /** The send-back comment (at most 500 characters, kept as the history note), or null. */
    private fun comment(context: TransitionContext): String? {
        val value = context.input[JobKind.COMMENT] ?: return null
        val text = (value as? String)?.trim() ?: throw ValidationFailedException("$INPUT.${JobKind.COMMENT}", "invalid")
        if (text.length > MAX_COMMENT) throw ValidationFailedException("$INPUT.${JobKind.COMMENT}", "too_long")
        return text.ifEmpty { null }
    }

    private companion object {
        const val ENTITY_ID = "entityId"
        val APPROVALS = setOf("approve", "request-approval")
        const val ENGAGEMENT_ID = "engagementId"
        const val JOB_ID = "jobId"
        const val PERIOD = "period"
        const val DUE = "due"
        const val BUDGET_HOURS = "budgetHours"
        const val FEE = "fee"
        const val BUDGET_AMOUNT = "budgetAmount"
        const val CURRENCY = "currency"
        const val INPUT = "input"
        const val YEAR_DIGITS = 4
        const val MAX_NRA_NUMBER = 60
        const val MAX_COMMENT = 500

        /** The fields whose change announces `work.job.planned.v1` (insights-service's planner and capacity). */
        val PLANNED = listOf(DUE, BUDGET_HOURS)

        /** The tables of records that name a job, and the reason a job they name is not deleted. */
        val DEPENDANTS =
            linkedMapOf(
                RecordTables.TASK to "has_tasks",
                RecordTables.REQUEST to "has_requests",
                RecordTables.APPROVAL to "has_approvals",
                RecordTables.TIME_ENTRY to "has_time_entries",
            )
    }
}
