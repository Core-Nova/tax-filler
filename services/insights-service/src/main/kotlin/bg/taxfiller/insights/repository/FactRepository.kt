package bg.taxfiller.insights.repository

import bg.taxfiller.insights.model.AbsenceSnapshot
import bg.taxfiller.insights.model.CapacitySnapshot
import bg.taxfiller.insights.model.DeadlineSnapshot
import bg.taxfiller.insights.model.FeedbackSnapshot
import bg.taxfiller.insights.model.InvoiceSnapshot
import bg.taxfiller.insights.model.ItemSnapshot
import bg.taxfiller.insights.model.JobSnapshot
import bg.taxfiller.insights.model.MeetingSnapshot
import bg.taxfiller.insights.model.MessageSnapshot
import bg.taxfiller.insights.model.RequestSnapshot
import bg.taxfiller.insights.model.SearchDocSnapshot
import bg.taxfiller.insights.model.TimeEntrySnapshot
import bg.taxfiller.insights.model.TimeSnapshot
import bg.taxfiller.insights.model.TriageSnapshot
import java.time.Instant
import java.util.UUID

/**
 * Writes the read models. Every write keeps the newest event's view: a snapshot older than what a row reflects (a
 * redelivery, an out-of-order delivery, a replay) changes nothing, so applying the same events again is harmless.
 * Callers bind the firm first (row-level security).
 */
interface FactRepository {
    fun saveJob(job: JobSnapshot)

    fun saveDeadline(deadline: DeadlineSnapshot)

    /** Closes the deadline unless something newer is known; a warning of the same instant wins (the deadline has another date). */
    fun closeDeadline(deadline: DeadlineSnapshot)

    fun saveInvoice(invoice: InvoiceSnapshot)

    fun saveWeek(week: TimeSnapshot)

    fun saveItem(item: ItemSnapshot)

    /** Keeps the newest sent and completed instants of the request apart, so the two events may arrive in any order. */
    fun saveRequest(request: RequestSnapshot)

    /** Keeps the earliest arrival and the newest change of a triage item. */
    fun saveTriage(triage: TriageSnapshot)

    /** Keeps the newest rating of a feedback request (a change within its 7 days replaces the earlier score). */
    fun saveFeedback(feedback: FeedbackSnapshot)

    /** AF26: keeps a client's message or a member's reply once (a redelivery changes nothing). */
    fun saveMessage(message: MessageSnapshot)

    fun saveTimeEntry(entry: TimeEntrySnapshot)

    /** Keeps the newest view of a meeting; a deleted one keeps its row (marked), so an older event cannot bring it back. */
    fun saveMeeting(meeting: MeetingSnapshot)

    /** Keeps the newest weekly hours of a member or of the firm's default; a removal keeps its row with no hours (AF36). */
    fun saveCapacity(capacity: CapacitySnapshot)

    /** Keeps [absence] unless it was removed already. */
    fun saveAbsence(absence: AbsenceSnapshot)

    /** Drops the dates of [absenceId]; the row stays so that an older event cannot bring the absence back. */
    fun removeAbsence(
        firmId: UUID,
        absenceId: UUID,
        membershipId: UUID,
        at: Instant,
    )

    /** Membership [membershipId] (identity) is account [accountSub]: absences name memberships. */
    fun saveMembership(
        firmId: UUID,
        membershipId: UUID,
        accountSub: String,
    )

    /** Indexes [doc] for search, or (label null) forgets its label: a removed record never matches again. */
    fun saveSearchDoc(doc: SearchDocSnapshot)

    /** The firm's read models took in an event that happened at [at] (the Today page's `asOf`). */
    fun touched(
        firmId: UUID,
        at: Instant,
    )
}
