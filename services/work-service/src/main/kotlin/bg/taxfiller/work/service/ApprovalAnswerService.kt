package bg.taxfiller.work.service

import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordRef
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.authz.PermissionGuard
import bg.taxfiller.work.event.ClientRecordFacts
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.ApprovalKind
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RecordView
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TransitionContext
import bg.taxfiller.work.repository.PortalDirectory
import java.util.UUID

/** A client's answer: `approve`, or `question` with the question asked. */
data class AnswerCommand(
    val answer: String,
    val question: String?,
    val ifMatch: String?,
)

/** What an answer needs besides the record core: the permission guard, the portal contacts, events and job moves. */
data class AnswerPorts(
    val guard: PermissionGuard,
    val portal: PortalDirectory,
    val events: WorkEventRecorder,
    val transitions: RecordTransitionService,
)

/**
 * `POST /v1/approvals/{id}/answer`: a portal contact of the approval's client group with the `approve` right (checked
 * before the handler: `portal.approve`) who also holds the approval's company (a portal access names its entities;
 * none means all) answers a waiting approval (`sent`, else 409 `transition_not_allowed`). Approving stores the time
 * and moves a job still in client_approval to ready_to_file, in the same transaction, as the system on the contact's
 * behalf (history names the contact). A question is stored on the approval (`data.question`, never in history or
 * events) and the job stays. `work.approval.answered.v1` carries the answer code only.
 */
class ApprovalAnswerService(
    core: RecordCore,
    private val ports: AnswerPorts,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val views = core.views
    private val clock = core.clock

    fun answer(
        caller: Caller,
        id: UUID,
        command: AnswerCommand,
    ): RecordView =
        transactions.inFirm(caller.firmId) {
            val current =
                store.reader.findForUpdate(ApprovalKind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()
            IfMatch.require(command.ifMatch, current.version)
            val entity = uuidIn(current.data, ENTITY_ID)
            if (!ports.portal.holds(caller.firmId, caller.sub, current.clientId!!, APPROVE_RIGHT, entity)) throw NotFoundException()
            val to = if (command.answer == APPROVE) ApprovalKind.APPROVED else ApprovalKind.QUERY
            val context = TransitionContext(caller, current, mapOf(ApprovalKind.QUESTION to command.question))
            val move = ApprovalKind.answers.move(current.status, to, context)
            caller.principal?.let {
                ports.guard.require(
                    it,
                    Permission.fromKey(move.permission)!!,
                    ClientReferences.resourceOf(ApprovalKind, current),
                )
            }
            val updated = store(caller, current, to, context)
            val facts = ClientRecordFacts(caller.firmId, current.id, current.clientId, uuidIn(current.data, ApprovalKind.CASE_ID))
            ports.events.approvalAnswered(caller.eventActorId, facts, to)
            if (to == ApprovalKind.APPROVED) moveJob(caller, uuidIn(current.data, ApprovalKind.JOB_ID)!!)
            views.view(ApprovalKind, caller, updated)
        }

    /**
     * AF60: the client approved the return in filing-service (`case.approved`, in person there): [approval], still
     * waiting, is answered `approved` as the system on her behalf ([caller] is `systemFor` the case's actor) and its job
     * moves to ready_to_file. Call inside the firm's transaction; nothing for an approval no longer waiting.
     */
    fun approveFromCase(
        caller: Caller,
        approval: StoredRecord,
    ) {
        if (approval.status != ApprovalKind.SENT) return
        val context = TransitionContext(caller, approval, emptyMap())
        val updated = store(caller, approval, ApprovalKind.APPROVED, context)
        val facts = ClientRecordFacts(caller.firmId, approval.id, approval.clientId!!, uuidIn(approval.data, ApprovalKind.CASE_ID))
        ports.events.approvalAnswered(caller.eventActorId, facts, ApprovalKind.APPROVED)
        uuidIn(updated.data, ApprovalKind.JOB_ID)?.let { moveJob(caller, it) }
    }

    private fun store(
        caller: Caller,
        current: StoredRecord,
        to: String,
        context: TransitionContext,
    ): StoredRecord {
        val now = clock.instant()
        val data = current.data.deepCopy().put(ApprovalKind.ANSWERED_AT, now.toString())
        if (to == ApprovalKind.QUERY) {
            data.put(ApprovalKind.QUESTION, MoveInputs.requiredText(context, ApprovalKind.QUESTION, MAX_QUESTION))
        } else {
            data.remove(ApprovalKind.QUESTION)
        }
        val updated = current.copy(version = current.version + 1, status = to, data = data, updatedAt = now)
        store.writer.update(ApprovalKind.table, store.rows.toRow(updated))
        val line = HistoryLine(now, caller.actorId, HistoryKind.TRANSITION, from = current.status, to = to)
        store.activity.add(RecordRef(caller.firmId, ApprovalKind.type, current.id), line)
        return updated
    }

    /** The client approved: the job, if still waiting for it, is ready to file. */
    private fun moveJob(
        caller: Caller,
        jobId: UUID,
    ) {
        val job = store.reader.findForUpdate(JobKind.table, caller.firmId, jobId)?.let(store.rows::toModel) ?: return
        if (job.status != JobKind.CLIENT_APPROVAL) return
        val system = Caller.systemFor(caller.firmId, caller.actorId)
        ports.transitions.moveIn(JobKind, system, job, MoveCommand(JobKind.READY, emptyMap(), null))
    }

    private companion object {
        const val APPROVE = "approve"
        const val APPROVE_RIGHT = "approve"
        const val ENTITY_ID = "entityId"
        const val MAX_QUESTION = 1000
    }
}
