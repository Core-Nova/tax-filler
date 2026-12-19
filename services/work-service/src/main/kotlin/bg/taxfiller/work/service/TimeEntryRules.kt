package bg.taxfiller.work.service

import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.LockReason
import bg.taxfiller.records.RecordLockedException
import bg.taxfiller.records.RecordRef
import bg.taxfiller.records.Transition
import bg.taxfiller.work.event.MemberWeek
import bg.taxfiller.work.event.TimeEntryFacts
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.IsoWeeks
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RecordChange
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TimeEntryKind
import bg.taxfiller.work.model.TimesheetKind
import bg.taxfiller.work.model.TransitionContext
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.model.WorkPermissions
import bg.taxfiller.work.repository.PlanningReader
import bg.taxfiller.work.repository.TimesheetStore
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Clock
import java.time.LocalDate
import java.util.UUID

/**
 * The weekly timesheets: found by member and ISO week, made (open, empty) when first read or with the week's first
 * entry, in the caller's firm transaction. A made week writes a `created` history line naming who caused it.
 */
class TimesheetBook(
    private val store: RecordStore,
    private val timesheets: TimesheetStore,
    private val json: ObjectMapper,
    private val clock: Clock,
) {
    fun find(
        firmId: UUID,
        memberId: String,
        week: String,
        forUpdate: Boolean = false,
    ): StoredRecord? = timesheets.find(firmId, memberId, week, forUpdate)?.let(store.rows::toModel)

    /** The member's week, made open and empty when it does not exist yet. */
    fun ensure(
        caller: Caller,
        memberId: String,
        week: String,
    ): StoredRecord {
        find(caller.firmId, memberId, week)?.let { return it }
        val now = clock.instant()
        val data =
            json.createObjectNode().apply {
                put(TimesheetKind.MEMBER_ID, memberId)
                put(TimesheetKind.WEEK, week)
            }
        val record = StoredRecord(UUID.randomUUID(), caller.firmId, null, 1, TimesheetKind.OPEN, data, now, now)
        if (timesheets.insertIfAbsent(store.rows.toRow(record))) {
            store.activity.add(
                RecordRef(caller.firmId, TimesheetKind.type, record.id),
                HistoryLine(now, caller.actorId, HistoryKind.CREATED),
            )
        }
        return find(caller.firmId, memberId, week)!!
    }

    /** 409 `record_locked` (`timesheet_submitted`) when the member's week is submitted or approved. */
    fun requireOpen(
        firmId: UUID,
        memberId: String,
        week: String,
    ) {
        val sheet = find(firmId, memberId, week) ?: return
        if (sheet.status != TimesheetKind.OPEN) throw RecordLockedException(LockReason.TIMESHEET_SUBMITTED)
    }
}

/**
 * A job's `spentHours`: the minutes of its time entries in hours (two decimals), recounted in the transaction of every
 * entry change. A filed job keeps what it had. A changed sum gives the job a new version and a history line. A sum
 * that grew may reach a share of the job's budget hours ([BudgetAlerts], AF36).
 */
class JobTime(
    private val store: RecordStore,
    private val planning: PlanningReader,
    private val clock: Clock,
    private val alerts: BudgetAlerts,
) {
    fun recount(
        caller: Caller,
        jobId: UUID,
    ) {
        val job = store.reader.findForUpdate(RecordTables.JOB, caller.firmId, jobId)?.let(store.rows::toModel) ?: return
        if (JobKind.ownLock(job) != null) return
        val hours = BigDecimal.valueOf(planning.minutesOfJob(caller.firmId, jobId)).divide(MINUTES_PER_HOUR, 2, RoundingMode.HALF_UP)
        val before =
            job.data
                .path(SPENT_HOURS)
                .takeIf { it.isNumber }
                ?.decimalValue()
        if (before != null && before.compareTo(hours) == 0) return
        if (before == null && hours.signum() == 0) return
        val now = clock.instant()
        val data = job.data.deepCopy().put(SPENT_HOURS, hours)
        store.writer.update(RecordTables.JOB, store.rows.toRow(job.copy(version = job.version + 1, data = data, updatedAt = now)))
        val line = HistoryLine(now, caller.actorId, HistoryKind.EDITED, changes = listOf(SPENT_HOURS))
        store.activity.add(RecordRef(caller.firmId, JobKind.type, jobId), line)
        if (before == null || hours > before) alerts.check(caller, job, hours)
    }

    private companion object {
        const val SPENT_HOURS = "spentHours"
        val MINUTES_PER_HOUR: BigDecimal = BigDecimal.valueOf(60)
    }
}

/** What time entry rules use besides the client check: the second permission, records, weeks and job hours. */
data class TimeEntryPorts(
    val permissions: FirmPermissions,
    val store: RecordStore,
    val book: TimesheetBook,
    val jobTime: JobTime,
    val events: WorkEventRecorder,
)

/**
 * Time entries: a member logs their own time (another member's needs `time.approve`, else 403); the member never
 * changes. Of a job (its client group), a task (its client group, if any), a client group the caller may log time
 * for, or the firm. `week` is the ISO week of `date`; a submitted or approved week takes no new entries (409
 * `record_locked`, `timesheet_submitted`). The week's timesheet is made with its first entry, and the job's
 * `spentHours` follow every change. `billable` defaults to true. Every change announces `work.time_entry.changed.v1`
 * (AX12, insights-service's hours).
 */
class TimeEntryRules(
    private val clients: ClientReferences,
    private val ports: TimeEntryPorts,
    /** Time tracking (AF24): the service's billable default and the value of every saved entry. */
    private val hooks: TimeEntryHooks = TimeEntryHooks.None,
) : RecordRules {
    override val type = TimeEntryKind.type

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data.deepCopy()
        val member = data.path(TimeEntryKind.MEMBER_ID).asText()
        if (draft.before != null &&
            member !=
            draft.before.data
                .path(TimeEntryKind.MEMBER_ID)
                .asText()
        ) {
            throw ValidationFailedException(TimeEntryKind.MEMBER_ID, "immutable")
        }
        if (member != draft.caller.sub) ports.permissions.require(draft.caller, WorkPermissions.TIME_APPROVE)
        val clientId = clientOf(draft, data)
        if (clientId != null) {
            clients.requireClient(draft.caller, clientId, WorkPermissions.TIME_SUBMIT)
            data.put(RecordRules.CLIENT_ID, clientId.toString())
        }
        val week = IsoWeeks.of(LocalDate.parse(data.path(TimeEntryKind.DATE).asText()))
        data.put(TimeEntryKind.WEEK, week)
        ports.book.requireOpen(draft.caller.firmId, member, week)
        if (!data.has(TimeEntryKind.BILLABLE)) data.put(TimeEntryKind.BILLABLE, billableDefault(draft, data))
        if (!data.has(TimeEntryKind.SOURCE)) data.put(TimeEntryKind.SOURCE, TimeEntryKind.SOURCE_MANUAL)
        return data
    }

    /** True, or the default of the service of the entry's job (AF24, `firm.time_tracking`). */
    private fun billableDefault(
        draft: Draft,
        data: ObjectNode,
    ): Boolean {
        val job = uuidIn(data, TimeEntryKind.JOB_ID)?.let { recordOf(draft, RecordTables.JOB, it, TimeEntryKind.JOB_ID) }
        return hooks.billableDefault(draft.caller.firmId, job?.data?.path("serviceKey")?.asText(null))
    }

    override fun saved(change: RecordChange) {
        hooks.saved(change)
        change.after?.let {
            ports.book.ensure(change.caller, it.data.path(TimeEntryKind.MEMBER_ID).asText(), it.data.path(TimeEntryKind.WEEK).asText())
        }
        setOfNotNull(jobOf(change.before), jobOf(change.after)).forEach { ports.jobTime.recount(change.caller, it) }
        val entry = change.after ?: change.before ?: return
        ports.events.timeEntryChanged(change.caller.eventActorId, factsOf(entry, change.after == null))
    }

    /** What `work.time_entry.changed.v1` says of [entry]: ids, the day, minutes and billable only, never the description. */
    private fun factsOf(
        entry: StoredRecord,
        deleted: Boolean,
    ): TimeEntryFacts =
        TimeEntryFacts(
            entry.firmId,
            entry.id,
            entry.data.path(TimeEntryKind.MEMBER_ID).asText(),
            LocalDate.parse(entry.data.path(TimeEntryKind.DATE).asText()),
            entry.data.path(TimeEntryKind.MINUTES).asInt(0),
            entry.data.path(TimeEntryKind.BILLABLE).asBoolean(true),
            jobOf(entry),
            entry.clientId,
            deleted,
        )

    /** The client group of the entry's job, else of its task, else the one it names; another one is `not_job_client`. */
    private fun clientOf(
        draft: Draft,
        data: ObjectNode,
    ): UUID? {
        val named = uuidIn(data, RecordRules.CLIENT_ID)
        val jobId = uuidIn(data, TimeEntryKind.JOB_ID)
        val taskId = uuidIn(data, TimeEntryKind.TASK_ID)
        val owner =
            when {
                jobId != null -> recordOf(draft, RecordTables.JOB, jobId, TimeEntryKind.JOB_ID).clientId
                taskId != null -> recordOf(draft, RecordTables.TASK, taskId, TimeEntryKind.TASK_ID).clientId
                else -> return named
            }
        if (named != null && owner != null && named != owner) throw ValidationFailedException(RecordRules.CLIENT_ID, "not_job_client")
        return owner ?: named
    }

    private fun recordOf(
        draft: Draft,
        table: String,
        id: UUID,
        field: String,
    ): StoredRecord =
        ports.store.reader
            .find(table, draft.caller.firmId, id)
            ?.let(ports.store.rows::toModel)
            ?: throw ValidationFailedException(field, "not_found")

    private fun jobOf(entry: StoredRecord?): UUID? = entry?.let { uuidIn(it.data, TimeEntryKind.JOB_ID) }
}

/**
 * Timesheet moves: `submit` stores `submittedAt`, `approve` stores `approvedBy`, `sendback` clears both and keeps
 * `input.comment` as the history note. Each move takes the week's entries to the timesheet's status (a new version
 * and a history line each) and `submit` and `approve` announce `work.timesheet.submitted.v1` / `.approved.v1`.
 */
class TimesheetRules(
    private val store: RecordStore,
    private val planning: PlanningReader,
    private val events: WorkEventRecorder,
    private val clock: Clock,
) : RecordRules {
    override val type = TimesheetKind.type

    override fun clientIdOf(draft: Draft): UUID? = null

    override fun moving(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): ObjectNode {
        val data = context.record.data.deepCopy()
        MoveInputs.text(context, TimesheetKind.COMMENT, MAX_COMMENT)
        when (move.to) {
            TimesheetKind.SUBMITTED -> data.put(TimesheetKind.SUBMITTED_AT, clock.instant().toString())
            TimesheetKind.APPROVED -> data.put(TimesheetKind.APPROVED_BY, context.caller.sub)
            else -> data.remove(listOf(TimesheetKind.SUBMITTED_AT, TimesheetKind.APPROVED_BY))
        }
        return data
    }

    override fun moveNote(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): String? = MoveInputs.text(context, TimesheetKind.COMMENT, MAX_COMMENT)

    override fun saved(change: RecordChange) {
        val before = change.before ?: return
        val after = change.after ?: return
        if (before.status == after.status) return
        val member = after.data.path(TimesheetKind.MEMBER_ID).asText()
        val week = after.data.path(TimesheetKind.WEEK).asText()
        val entries = planning.entriesOfWeek(after.firmId, member, week).map(store.rows::toModel)
        entries.forEach { follow(change.caller, it, after.status) }
        val minutes = entries.sumOf { it.data.path(TimeEntryKind.MINUTES).asInt(0) }
        val facts = MemberWeek(after.firmId, UUID.fromString(member), week, minutes)
        when (after.status) {
            TimesheetKind.SUBMITTED -> events.timesheetSubmitted(change.caller.eventActorId, facts)
            TimesheetKind.APPROVED -> events.timesheetApproved(change.caller.eventActorId, facts)
        }
    }

    /** The entry takes the week's status, with a history line. */
    private fun follow(
        caller: Caller,
        entry: StoredRecord,
        status: String,
    ) {
        if (entry.status == status) return
        val move = TimeEntryKind.follows.move(entry.status, status, TransitionContext(caller, entry, emptyMap()))
        val now = clock.instant()
        store.writer.update(
            RecordTables.TIME_ENTRY,
            store.rows.toRow(entry.copy(version = entry.version + 1, status = move.to, updatedAt = now)),
        )
        val line = HistoryLine(now, caller.actorId, HistoryKind.TRANSITION, from = entry.status, to = status)
        store.activity.add(RecordRef(caller.firmId, TimeEntryKind.type, entry.id), line)
    }

    private companion object {
        const val MAX_COMMENT = 500
    }
}
