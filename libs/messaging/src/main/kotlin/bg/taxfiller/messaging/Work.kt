package bg.taxfiller.messaging

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * Events and commands of work-service (AX07, contracts/asyncapi/events.yaml): a job moved to another status, a job's
 * preparer or reviewer changed, a document request was sent or completed, a client approval was requested or
 * answered, a member's week of time was submitted or approved, the command `work.create_from_template`
 * (automations and other services ask for a job) and the command `work.create_task` (conversation-service's triage). Stream `WORK`, subjects `work.>`, kept 30 days like the other firm events. Ids and status codes only, never a
 * name, a title or an amount.
 */
object WorkEvents {
    const val STREAM = "WORK"
    const val JOB_STATUS_CHANGED = "work.job.status_changed.v1"
    const val JOB_ASSIGNED = "work.job.assigned.v1"
    const val CREATE_FROM_TEMPLATE = "work.create_from_template"
    const val CREATE_TASK = "work.create_task"
    const val REQUEST_SENT = "work.request.sent.v1"
    const val REQUEST_COMPLETED = "work.request.completed.v1"
    const val APPROVAL_REQUESTED = "work.approval.requested.v1"
    const val APPROVAL_ANSWERED = "work.approval.answered.v1"
    const val TIMESHEET_SUBMITTED = "work.timesheet.submitted.v1"
    const val TIMESHEET_APPROVED = "work.timesheet.approved.v1"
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
 * Payload of the command `work.create_from_template`: make a job for [clientId]. Until a template store exists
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

/**
 * Payload of the command `work.create_task`: make task [taskId] (the asker chose the id, so it can keep it at once).
 * [sourceRef] is the record the task comes from (`conversation:triage-item:{id}`): the task's title and any text stay
 * with that record's owner, the task holds the reference only. [source] is `triage`. Ids, codes and a date only.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class CreateTask(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val taskId: UUID,
    val source: String,
    val sourceRef: String,
    val clientId: UUID? = null,
    val entityId: UUID? = null,
    val assigneeId: UUID? = null,
    val due: LocalDate? = null,
)

/** Payload of `work.request.sent.v1`: a document request went to the client (made, or reopened). */
data class RequestSent(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val requestId: UUID,
    val clientId: UUID,
)

/** Payload of `work.request.completed.v1`: every item of the request is in. */
data class RequestCompleted(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val requestId: UUID,
    val clientId: UUID,
)

/** Payload of `work.approval.requested.v1`: the client is asked to approve the work of [jobId]. */
data class ApprovalRequested(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val approvalId: UUID,
    val clientId: UUID,
    val jobId: UUID,
)

/** Payload of `work.approval.answered.v1`: [answer] is `approved` or `query`, never the client's question. */
data class ApprovalAnswered(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val approvalId: UUID,
    val clientId: UUID,
    val answer: String,
)

/** Payload of `work.timesheet.submitted.v1`: [memberId] (account id) submitted ISO [week] (`2026-W49`). */
data class TimesheetSubmitted(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val memberId: UUID,
    val week: String,
)

/** Payload of `work.timesheet.approved.v1`: the week of [memberId] was approved (billing reads time-based fees from it). */
data class TimesheetApproved(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val memberId: UUID,
    val week: String,
)
