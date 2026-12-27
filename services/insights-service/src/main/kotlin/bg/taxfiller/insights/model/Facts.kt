package bg.taxfiller.insights.model

import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * A job as work-service's job events describe it. [status] is null when the event does not name it (an assignment
 * from before AX12); [membersKnown] is false when the event does not say who prepares and reviews it and when it is
 * due (also from before AX12): the read model then keeps what it had. [at] is the event's `occurredAt`.
 */
data class JobSnapshot(
    val firmId: UUID,
    val jobId: UUID,
    val clientId: UUID?,
    val status: String?,
    val preparerId: String?,
    val reviewerId: String?,
    val due: LocalDate?,
    val membersKnown: Boolean,
    val at: Instant,
    /** Only `work.job.planned.v1` names the budget ([budgetKnown]); other job events keep what the row had. */
    val budgetHours: BigDecimal? = null,
    val budgetKnown: Boolean = false,
    /** The day the job was filed (a move to `filed`); null keeps what the row had. */
    val filedOn: LocalDate? = null,
)

/** A deadline work-service's scheduler reported due soon or missed; [due] is the date it falls on. */
data class DeadlineSnapshot(
    val firmId: UUID,
    val deadlineId: UUID,
    val jobId: UUID?,
    val clientId: UUID?,
    val state: String,
    val days: Int,
    val due: LocalDate,
    val at: Instant,
)

/**
 * A firm invoice's payment state from billing-service's events. The partly paid event (`partial`, AX12) only moves an issued or
 * partly paid invoice (never an overdue, paid or credited one: billing keeps those states while a part payment comes in), and a
 * later overdue, paid or credited event always takes over from `partial`. The issued event (since AX12) names the [dueDate] (never an
 * amount); [issuedOn] and [paidOn] are the days of the issued and paid events. Null keeps what the row
 * had, whatever order the events arrive in.
 */
data class InvoiceSnapshot(
    val firmId: UUID,
    val invoiceId: UUID,
    val clientId: UUID,
    val status: String,
    val daysOverdue: Int?,
    val at: Instant,
    val dueDate: LocalDate? = null,
    val issuedOn: LocalDate? = null,
    val paidOn: LocalDate? = null,
)

/** One time entry of work-service after a change ([deleted] when it was deleted). */
data class TimeEntrySnapshot(
    val firmId: UUID,
    val entryId: UUID,
    val memberId: String,
    val day: LocalDate,
    val minutes: Int,
    val billable: Boolean,
    val jobId: UUID?,
    val clientId: UUID?,
    val deleted: Boolean,
    val at: Instant,
)

/** The weekly hours of [memberId] (null: the firm's default) from work-service; null [weeklyHours] takes the member's own away (AF36). */
data class CapacitySnapshot(
    val firmId: UUID,
    val memberId: String?,
    val weeklyHours: BigDecimal?,
    val at: Instant,
)

/** A member's absence from identity: the membership and the days only, never a reason. */
data class AbsenceSnapshot(
    val firmId: UUID,
    val absenceId: UUID,
    val membershipId: UUID,
    val from: LocalDate,
    val to: LocalDate,
    val at: Instant,
)

/** One record of the search feed; [label] is null when the source removed the record. */
data class SearchDocSnapshot(
    val firmId: UUID,
    val docType: String,
    val docId: UUID,
    val clientId: UUID?,
    val state: String?,
    val label: String?,
    val at: Instant,
)

/** A member's ISO week of time, submitted or approved; [minutes] when the event names them. */
data class TimeSnapshot(
    val firmId: UUID,
    val memberId: String,
    val week: String,
    val state: String,
    val minutes: Int?,
    val at: Instant,
)

/** Something else a member's day shows: an approval asked for, an AML file, an expiring power of attorney or КЕП. */
data class ItemSnapshot(
    val firmId: UUID,
    val kind: String,
    val refId: UUID,
    val clientId: UUID?,
    val memberId: String?,
    val state: String,
    val due: LocalDate?,
    val at: Instant,
)

/** A document request of work-service sent (made or reopened: [sentAt]) or completed ([completedAt]); one of the two is set. */
data class RequestSnapshot(
    val firmId: UUID,
    val requestId: UUID,
    val clientId: UUID,
    val sentAt: Instant?,
    val completedAt: Instant?,
)

/**
 * A triage item of conversation-service: [created] when the item arrived, else a change to [state], [assigneeId] and
 * [clientId] at [at]. The row keeps the earliest arrival and the newest change.
 */
data class TriageSnapshot(
    val firmId: UUID,
    val itemId: UUID,
    val created: Boolean,
    val state: String,
    val assigneeId: String?,
    val clientId: UUID?,
    val at: Instant,
)

/**
 * AF26: a message of a thread: a client's that arrived ([outgoing] false, no member) or a member's reply ([outgoing] true,
 * [memberId] its author), at [at]. [clientId] is null while the thread is filed to no client group.
 */
data class MessageSnapshot(
    val firmId: UUID,
    val messageId: UUID,
    val threadId: UUID,
    val clientId: UUID?,
    val outgoing: Boolean,
    val memberId: String?,
    val at: Instant,
)

/** A client's rating (1 to 5) of a filed job or a firm reply, for [memberId] (the preparer or the author; null when none). */
data class FeedbackSnapshot(
    val firmId: UUID,
    val feedbackId: UUID,
    val clientId: UUID,
    val memberId: String?,
    val kind: String,
    val score: Int,
    val at: Instant,
)

/**
 * A meeting of work-service after a change: ids, instants and the status code only. [clientId] and [hostId] are null
 * when the event names none; [deleted] when the meeting was deleted.
 */
data class MeetingSnapshot(
    val firmId: UUID,
    val meetingId: UUID,
    val clientId: UUID?,
    val hostId: String?,
    val start: Instant,
    val end: Instant?,
    val status: String,
    val deleted: Boolean,
    val at: Instant,
)

/** The codes the read models keep. */
object FactCodes {
    const val INVOICE_ISSUED = "issued"
    const val INVOICE_PARTLY_PAID = "partial"
    const val INVOICE_PAID = "paid"
    const val INVOICE_OVERDUE = "overdue"
    const val INVOICE_CREDITED = "credited"

    const val DEADLINE_DUE_SOON = "due_soon"
    const val DEADLINE_MISSED = "missed"

    /** Met, deleted or moved after a warning (TX30): kept so that a late warning cannot return, left out of every report. */
    const val DEADLINE_CLOSED = "closed"

    const val WEEK_SUBMITTED = "submitted"
    const val WEEK_APPROVED = "approved"

    const val KIND_APPROVAL = "approval"
    const val KIND_AML = "aml"
    const val KIND_POA = "poa"
    const val KIND_KEP = "kep"
    const val KIND_TRIAGE = "triage"

    /** A triage item assigned and waiting (not snoozed or done). */
    const val TRIAGE_ASSIGNED = "assigned"
    const val TRIAGE_NEW = "new"
    const val TRIAGE_DONE = "done"

    const val APPROVAL_REQUESTED = "requested"
    const val EXPIRING = "expiring"

    const val AML_SUBMITTED = "submitted"
    const val AML_HIGH_RISK = "high_risk"
    const val AML_APPROVED = "approved"
    const val AML_REREVIEW_DUE = "rereview_due"

    /** work-service's job statuses after which a job is no one's open work. */
    val JOB_DONE = setOf("filed", "invoiced")

    /** Job statuses with no work left before filing (the job is no longer at risk). */
    val JOB_READY = setOf("ready_to_file", "filed", "invoiced")

    const val JOB_REVIEW = "review"

    /** work-service's meeting status after which a meeting no longer takes place. */
    const val MEETING_CANCELLED = "cancelled"
}
