package bg.taxfiller.messaging

import com.fasterxml.jackson.annotation.JsonInclude
import java.math.BigDecimal
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * Events and commands of work-service (AX07, contracts/asyncapi/events.yaml): a job moved to another status, a job's
 * preparer or reviewer changed, a document request was sent or completed, a client approval was requested or
 * answered, a member's week of time was submitted or approved, a job was planned and a time entry changed (AX12), the command `work.create_from_template`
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

    /** AX12: a job was made, or its due date or budget changed (insights-service's planner and capacity). */
    const val JOB_PLANNED = "work.job.planned.v1"

    /** AX12: a time entry was logged, changed or deleted (insights-service's hours, utilisation and WIP). */
    const val TIME_ENTRY_CHANGED = "work.time_entry.changed.v1"

    /** AF36: a member's weekly hours, or the firm's default, were set or taken away (insights-service's capacity). */
    const val CAPACITY_CHANGED = "work.capacity.changed.v1"

    /** A meeting was booked, changed, cancelled or deleted (for the planner; insights-service has no consumer yet). */
    const val MEETING_CHANGED = "work.meeting.changed.v1"

    /** TX30: an open deadline is close, passed, or is over (met, deleted or moved) after one of the first two. */
    const val DEADLINE_DUE_SOON = "work.deadline.due_soon.v1"
    const val DEADLINE_MISSED = "work.deadline.missed.v1"
    const val DEADLINE_CLOSED = "work.deadline.closed.v1"
    val RETENTION: Duration = Duration.ofDays(30)

    val streamSpec = StreamSpec(STREAM, listOf("work.>"), RETENTION)
}

/**
 * Payload of `work.job.status_changed.v1`: [memberIds] are the job's preparer and reviewer (account ids) after the
 * move. [actorId] is null when the system moved it. Since AX12 it also names which member is which ([preparerId],
 * [reviewerId]) and the job's [due] date, so insights-service keeps its read model from the event alone; they are
 * written as null when the job has none, and a payload from before AX12 has none of the three keys.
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
    val preparerId: String? = null,
    val reviewerId: String? = null,
    val due: LocalDate? = null,
)

/**
 * Payload of `work.job.assigned.v1`: the job's preparer and reviewer (account ids) after the change. Since AX12 also
 * the job's client group, status, [preparerId], [reviewerId] and [due] date (null when the job has none), as in
 * [JobStatusChanged].
 */
data class JobAssigned(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val jobId: UUID,
    val memberIds: List<String>,
    val clientId: UUID? = null,
    val status: String? = null,
    val preparerId: String? = null,
    val reviewerId: String? = null,
    val due: LocalDate? = null,
)

/**
 * Payload of `work.job.planned.v1` (AX12): job [jobId] was made, or its [due] date or [budgetHours] changed. It names
 * what [JobAssigned] names (status, preparer, reviewer, due date; null when the job has none) and the job's budget in
 * hours (null when it has none), so insights-service plans capacity from events alone. Ids, codes, a date and hours only.
 */
data class JobPlanned(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val jobId: UUID,
    val clientId: UUID,
    val status: String,
    val preparerId: String?,
    val reviewerId: String?,
    val due: LocalDate?,
    val budgetHours: BigDecimal?,
)

/**
 * Payload of `work.capacity.changed.v1` (AF36): the weekly working hours of member [memberId] (account id; null: the firm's
 * default for members without their own) are now [weeklyHours]; null [weeklyHours] takes the member's own hours away, so the
 * default applies again. Ids and hours only.
 */
data class CapacityChanged(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val memberId: String?,
    val weeklyHours: BigDecimal?,
)

/**
 * Payload of `work.time_entry.changed.v1` (AX12): the state of time entry [timeEntryId] after it was logged, changed
 * or deleted ([deleted]): whose time ([memberId], account id), the day, the minutes, whether billable, and the job and
 * client group it is for (null when none). Never the entry's description.
 */
data class TimeEntryChanged(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val timeEntryId: UUID,
    val memberId: String,
    val date: LocalDate,
    val minutes: Int,
    val billable: Boolean,
    val jobId: UUID?,
    val clientId: UUID?,
    val deleted: Boolean,
)

/**
 * Payload of `work.meeting.changed.v1`: a meeting was booked, changed, moved, cancelled or deleted ([deleted]; the other
 * fields are its last state): its client group, host (account id, null when none), start, end (null when none) and
 * status code. Never its title, place or notes.
 */
data class MeetingChanged(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val meetingId: UUID,
    val clientId: UUID,
    val hostId: String?,
    val start: Instant,
    val end: Instant?,
    val status: String,
    val deleted: Boolean,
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
 * [assigneeChosen] is true when a person named the assignee: the task stays with them even while they are away (AF05);
 * otherwise (missing too) the assignee is the asker's default and work-service may give the task to their cover.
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
    val assigneeChosen: Boolean? = null,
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

/**
 * Payload of `work.timesheet.submitted.v1`: [memberId] (account id) submitted ISO [week] (`2026-W49`); [minutes] is
 * the week's total time (AX12, for insights-service; absent in payloads from before).
 */
data class TimesheetSubmitted(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val memberId: UUID,
    val week: String,
    val minutes: Int? = null,
)

/**
 * Payload of `work.timesheet.approved.v1`: the week of [memberId] was approved (billing reads time-based fees from it);
 * [minutes] as in [TimesheetSubmitted].
 */
data class TimesheetApproved(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val memberId: UUID,
    val week: String,
    val minutes: Int? = null,
)

/**
 * Payload of `work.deadline.due_soon.v1` ([days] left) and `work.deadline.missed.v1` ([days] late), from work-service's
 * deadline reminders (TX30). [jobId] is the job the deadline belongs to, if any, and
 * [clientId] its client group (an optional field added with AX12 so readers can filter by access without the job).
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class DeadlineAlert(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val deadlineId: UUID,
    val days: Int,
    val jobId: UUID? = null,
    val clientId: UUID? = null,
)

/** Payload of `work.deadline.closed.v1` (TX30): a deadline announced by a [DeadlineAlert] no longer counts, with that date at least. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class DeadlineClosed(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val deadlineId: UUID,
    val jobId: UUID? = null,
    val clientId: UUID? = null,
)
