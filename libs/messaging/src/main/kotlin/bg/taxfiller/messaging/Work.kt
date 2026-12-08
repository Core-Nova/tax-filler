package bg.taxfiller.messaging

import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * Events and commands of work-service (AX07, contracts/asyncapi/events.yaml): a job moved to another status, a job's
 * preparer or reviewer changed, and the command `work.create_from_template` (automations and other services ask for a
 * job). Stream `WORK`, subjects `work.>`, kept 30 days like the other firm events. Ids and status codes only, never a
 * name, a title or an amount.
 */
object WorkEvents {
    const val STREAM = "WORK"
    const val JOB_STATUS_CHANGED = "work.job.status_changed.v1"
    const val JOB_ASSIGNED = "work.job.assigned.v1"
    const val CREATE_FROM_TEMPLATE = "work.create_from_template"
    val RETENTION: Duration = Duration.ofDays(30)

    val streamSpec = StreamSpec(STREAM, listOf("work.>"), RETENTION)
}

/**
 * Payload of `work.job.status_changed.v1`: [memberIds] are the job's preparer and reviewer (account ids) after the
 * move. [actorId] is null when the system moved it.
 */
data class JobStatusChanged(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val jobId: UUID,
    val clientId: UUID,
    val from: String,
    val to: String,
    val memberIds: List<String>,
)

/** Payload of `work.job.assigned.v1`: the job's preparer and reviewer (account ids) after the change. */
data class JobAssigned(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val jobId: UUID,
    val memberIds: List<String>,
)

/**
 * Payload of the command `work.create_from_template`: make a job for [clientId]. Until templates exist (AX07 slice C)
 * work-service needs [entityId] and [serviceKey] to make one; a command without them is acknowledged and ignored.
 * [source] is `automation` or `proposal`.
 */
data class CreateFromTemplate(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val templateId: UUID,
    val clientId: UUID,
    val source: String,
    val engagementId: UUID? = null,
    val period: String? = null,
    val entityId: UUID? = null,
    val serviceKey: String? = null,
)
