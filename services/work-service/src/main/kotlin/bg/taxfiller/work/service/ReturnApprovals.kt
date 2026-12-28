package bg.taxfiller.work.service

import bg.taxfiller.messaging.CaseEvents
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import bg.taxfiller.work.dto.FilingCaseEvent
import bg.taxfiller.work.model.Actor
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
    val lockTimes: CaseLockTimes,
)

/**
 * work-service follows the legal approval, which is filing-service's (AF60, flag `portal.journey`, read per firm):
 * `case.awaiting_approval` for a case with a job moves the job to client_approval (from waiting, in progress or review),
 * which opens the client approval with the case unless one is already waiting (an approval the firm opened by hand is
 * reused and gets the case) (`work.approval.requested.v1` with `caseId`, the existing notice);
 * `case.approved` answers that approval `approved` on behalf of the case's actor (the client, in person in filing) and
 * moves the job to ready_to_file. The two events come through two consumers, so `case.approved` can be read first: the job
 * then takes both steps at once, and the late `case.awaiting_approval` finds it past that step. Each event once per firm;
 * a case without a job, or a job already past the step, changes nothing. Neither does an event from before the case last
 * came back for changes ([CaseLockTimes]): the client approved, or was asked about, a version that is no longer the return.
 */
class ReturnApprovals(
    core: RecordCore,
    private val ports: ReturnApprovalPorts,
) {
    private val transactions = core.transactions
    private val store = core.store
    private val clock = core.clock

    fun awaitingApproval(event: FilingCaseEvent) {
        handle(event, CaseEvents.AWAITING_APPROVAL) { firmId, job -> askClient(firmId, job, event.caseId) }
    }

    /** The job waits for the client from here on, which opens the approval; a job past that step stays as it is. */
    private fun askClient(
        firmId: UUID,
        job: StoredRecord,
        caseId: UUID,
    ): StoredRecord {
        waitingApproval(firmId, job)?.let { stampCase(it, caseId) }
        if (job.status !in BEFORE_APPROVAL) return job
        return ports.transitions.moveIn(JobKind, Caller.system(firmId), job, MoveCommand(JobKind.CLIENT_APPROVAL, emptyMap(), null))
    }

    fun approved(event: FilingCaseEvent) {
        handle(event, CaseEvents.APPROVED) { firmId, found ->
            val job = askClient(firmId, found, event.caseId)
            val caller = event.actorId?.let { Caller.systemFor(firmId, it) } ?: Caller.system(firmId)
            val waiting = waitingApproval(firmId, job)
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
            if (event.occurredAt?.let { ports.lockTimes.reopenedSince(firmId, event.caseId, it) } == true) return@inFirm
            if (ports.consumed.firstTime(firmId, event.eventId, subject, clock.instant())) {
                jobOf(firmId, event.caseId)?.let { work(firmId, it) }
            }
        }
    }

    /** The approval of [job] waiting for the client (`sent`), locked; one the firm opened by hand counts too. */
    private fun waitingApproval(
        firmId: UUID,
        job: StoredRecord,
    ): StoredRecord? =
        store.reader
            .withField(RecordTables.APPROVAL, firmId, ApprovalKind.JOB_ID, job.id.toString())
            .firstOrNull { it.status == ApprovalKind.SENT }
            ?.let { store.reader.findForUpdate(RecordTables.APPROVAL, firmId, it.id) }
            ?.let(store.rows::toModel)

    /**
     * A waiting approval the firm opened by hand is the return's approval: it gets the case (a history line naming
     * `caseId`), so no second one is opened (the job's move sees one waiting).
     */
    private fun stampCase(
        approval: StoredRecord,
        caseId: UUID,
    ) {
        if (approval.data.hasNonNull(ApprovalKind.CASE_ID)) return
        val now = clock.instant()
        val data = approval.data.deepCopy().put(ApprovalKind.CASE_ID, caseId.toString())
        val updated = approval.copy(version = approval.version + 1, data = data, updatedAt = now)
        store.writer.update(RecordTables.APPROVAL, store.rows.toRow(updated))
        val line = HistoryLine(now, Actor.SYSTEM_ID, HistoryKind.EDITED, changes = listOf(ApprovalKind.CASE_ID))
        store.activity.add(RecordRef(approval.firmId, ApprovalKind.type, approval.id), line)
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
