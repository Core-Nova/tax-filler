package bg.taxfiller.work.service

import bg.taxfiller.messaging.CaseEvents
import bg.taxfiller.work.dto.FilingCaseEvent
import bg.taxfiller.work.model.ApprovalKind
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.repository.ConsumedEvents
import java.util.UUID

/** What following filing's approval uses besides the record core. */
data class ReturnApprovalPorts(
    val transitions: RecordTransitionService,
    val answers: ApprovalAnswerService,
    val consumed: ConsumedEvents,
    val flags: FeatureFlags,
)

/**
 * work-service follows the legal approval, which is filing-service's (AF60, flag `portal.journey`, read per firm):
 * `case.awaiting_approval` for a case with a job moves the job to client_approval (from waiting, in progress or review),
 * which opens the client approval with the case (`work.approval.requested.v1` with `caseId`, the existing notice);
 * `case.approved` answers that approval `approved` on behalf of the case's actor (the client, in person in filing) and
 * moves the job to ready_to_file. Each event once per firm; a case without a job, or a job already past that step,
 * changes nothing.
 */
class ReturnApprovals(
    core: RecordCore,
    private val ports: ReturnApprovalPorts,
) {
    private val transactions = core.transactions
    private val store = core.store
    private val clock = core.clock

    fun awaitingApproval(event: FilingCaseEvent) {
        handle(event, CaseEvents.AWAITING_APPROVAL) { firmId, job ->
            if (job.status in BEFORE_APPROVAL) {
                ports.transitions.moveIn(JobKind, Caller.system(firmId), job, MoveCommand(JobKind.CLIENT_APPROVAL, emptyMap(), null))
            }
        }
    }

    fun approved(event: FilingCaseEvent) {
        handle(event, CaseEvents.APPROVED) { firmId, job ->
            val caller = event.actorId?.let { Caller.systemFor(firmId, it) } ?: Caller.system(firmId)
            val waiting =
                store.reader
                    .withField(RecordTables.APPROVAL, firmId, ApprovalKind.JOB_ID, job.id.toString())
                    .firstOrNull { it.status == ApprovalKind.SENT }
                    ?.let { store.reader.findForUpdate(RecordTables.APPROVAL, firmId, it.id) }
                    ?.let(store.rows::toModel)
            if (waiting != null) {
                ports.answers.approveFromCase(caller, waiting)
            } else if (job.status == JobKind.CLIENT_APPROVAL) {
                ports.transitions.moveIn(JobKind, caller, job, MoveCommand(JobKind.READY, emptyMap(), null))
            }
        }
    }

    private fun handle(
        event: FilingCaseEvent,
        subject: String,
        work: (UUID, StoredRecord) -> Unit,
    ) {
        val firmId = event.firmId ?: return
        if (!on(firmId)) return
        transactions.inFirm(firmId) {
            if (ports.consumed.firstTime(firmId, event.eventId, subject, clock.instant())) {
                jobOf(firmId, event.caseId)?.let { work(firmId, it) }
            }
        }
    }

    private fun jobOf(
        firmId: UUID,
        caseId: UUID,
    ): StoredRecord? =
        store.reader
            .withField(RecordTables.JOB, firmId, JobKind.CASE_ID, caseId.toString())
            .firstOrNull()
            ?.let { store.reader.findForUpdate(RecordTables.JOB, firmId, it.id) }
            ?.let(store.rows::toModel)

    private fun on(firmId: UUID): Boolean =
        ports.flags.enabled(FeatureFlags.WORK, firmId.toString(), emptySet()) &&
            ports.flags.enabled(FeatureFlags.JOURNEY, firmId.toString(), emptySet())

    private companion object {
        val BEFORE_APPROVAL = setOf(JobKind.WAITING, JobKind.IN_PROGRESS, JobKind.REVIEW)
    }
}
