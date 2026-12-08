package bg.taxfiller.work.event

import bg.taxfiller.messaging.JobAssigned
import bg.taxfiller.messaging.JobStatusChanged
import bg.taxfiller.messaging.OutboxWriter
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

    private fun add(
        id: UUID,
        subject: String,
        payload: Any,
    ) = outbox.add(id, subject, json.writeValueAsString(payload), clock.instant())
}
