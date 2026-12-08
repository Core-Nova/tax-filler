package bg.taxfiller.work.event

import bg.taxfiller.messaging.ApprovalAnswered
import bg.taxfiller.messaging.ApprovalRequested
import bg.taxfiller.messaging.JobAssigned
import bg.taxfiller.messaging.JobStatusChanged
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.NotifyRequested
import bg.taxfiller.messaging.OutboxWriter
import bg.taxfiller.messaging.RequestCompleted
import bg.taxfiller.messaging.RequestSent
import bg.taxfiller.messaging.WorkEvents
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.util.UUID

/** What a job event names: the job, its client group and its preparer and reviewer (account ids). */
data class JobFacts(
    val firmId: UUID,
    val jobId: UUID,
    val clientId: UUID,
    val memberIds: List<String>,
)

/** What an event about a request or an approval names: the record and its client group. */
data class ClientRecordFacts(
    val firmId: UUID,
    val recordId: UUID,
    val clientId: UUID,
)

/** A `notify.requested` command: whom to notify ([recipientIds], account ids) by [eventKey], with id [refs] only. */
data class NotifyCommand(
    val firmId: UUID,
    val eventKey: String,
    val recipientIds: List<String>,
    val refs: Map<String, String>,
)

/**
 * Records work-service's events in the caller's transaction through its outbox; the relay publishes them with the
 * event id as the message id. Ids and status codes only: never a title, a note or an amount. [actorId] is the member
 * who acted (token `act.sub`, else `sub`), or null when the system did.
 */
interface WorkEventRecorder {
    fun jobStatusChanged(
        actorId: String?,
        job: JobFacts,
        from: String,
        to: String,
    )

    fun jobAssigned(
        actorId: String?,
        job: JobFacts,
    )

    /** `work.request.sent.v1`: a request was made or reopened. */
    fun requestSent(
        actorId: String?,
        request: ClientRecordFacts,
    )

    /** `work.request.completed.v1`: its last item arrived. */
    fun requestCompleted(
        actorId: String?,
        request: ClientRecordFacts,
    )

    /** `work.approval.requested.v1`: the client is asked to approve [jobId]'s work. */
    fun approvalRequested(
        actorId: String?,
        approval: ClientRecordFacts,
        jobId: UUID,
    )

    /** `work.approval.answered.v1`: [answer] is the approval's new status (`approved`, `query`). */
    fun approvalAnswered(
        actorId: String?,
        approval: ClientRecordFacts,
        answer: String,
    )

    /** The command `notify.requested` (a reminder to a client's portal contacts). */
    fun notifyRequested(
        actorId: String?,
        command: NotifyCommand,
    )
}

class OutboxWorkEventRecorder(
    private val outbox: OutboxWriter,
    private val json: ObjectMapper,
    private val clock: Clock,
) : WorkEventRecorder {
    override fun jobStatusChanged(
        actorId: String?,
        job: JobFacts,
        from: String,
        to: String,
    ) {
        val id = UUID.randomUUID()
        val payload = JobStatusChanged(id, clock.instant(), job.firmId, actorId, job.jobId, job.clientId, from, to, job.memberIds)
        add(id, WorkEvents.JOB_STATUS_CHANGED, payload)
    }

    override fun jobAssigned(
        actorId: String?,
        job: JobFacts,
    ) {
        val id = UUID.randomUUID()
        add(id, WorkEvents.JOB_ASSIGNED, JobAssigned(id, clock.instant(), job.firmId, actorId, job.jobId, job.memberIds))
    }

    override fun requestSent(
        actorId: String?,
        request: ClientRecordFacts,
    ) {
        val id = UUID.randomUUID()
        add(id, WorkEvents.REQUEST_SENT, RequestSent(id, clock.instant(), request.firmId, actorId, request.recordId, request.clientId))
    }

    override fun requestCompleted(
        actorId: String?,
        request: ClientRecordFacts,
    ) {
        val id = UUID.randomUUID()
        val payload = RequestCompleted(id, clock.instant(), request.firmId, actorId, request.recordId, request.clientId)
        add(id, WorkEvents.REQUEST_COMPLETED, payload)
    }

    override fun approvalRequested(
        actorId: String?,
        approval: ClientRecordFacts,
        jobId: UUID,
    ) {
        val id = UUID.randomUUID()
        val payload = ApprovalRequested(id, clock.instant(), approval.firmId, actorId, approval.recordId, approval.clientId, jobId)
        add(id, WorkEvents.APPROVAL_REQUESTED, payload)
    }

    override fun approvalAnswered(
        actorId: String?,
        approval: ClientRecordFacts,
        answer: String,
    ) {
        val id = UUID.randomUUID()
        val payload = ApprovalAnswered(id, clock.instant(), approval.firmId, actorId, approval.recordId, approval.clientId, answer)
        add(id, WorkEvents.APPROVAL_ANSWERED, payload)
    }

    override fun notifyRequested(
        actorId: String?,
        command: NotifyCommand,
    ) {
        val id = UUID.randomUUID()
        val payload = NotifyRequested(id, clock.instant(), command.firmId, actorId, command.eventKey, command.recipientIds, command.refs)
        add(id, NotifyContract.REQUESTED, payload)
    }

    private fun add(
        id: UUID,
        subject: String,
        payload: Any,
    ) = outbox.add(id, subject, json.writeValueAsString(payload), clock.instant())
}
