package bg.taxfiller.insights.service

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
import bg.taxfiller.insights.repository.FactRepository
import java.time.Instant
import java.util.UUID

/**
 * Applies what one event says to the read models, in a transaction bound to the event's firm, and notes when the
 * firm's read models last took in an event. The repository keeps each row's newest view, so redeliveries and replays
 * are harmless.
 */
class FactProjectionService(
    private val facts: FactRepository,
    private val transactions: FirmTransactions,
) {
    fun job(job: JobSnapshot) = apply(job.firmId, job.at) { facts.saveJob(job) }

    fun deadline(deadline: DeadlineSnapshot) = apply(deadline.firmId, deadline.at) { facts.saveDeadline(deadline) }

    fun deadlineClosed(deadline: DeadlineSnapshot) = apply(deadline.firmId, deadline.at) { facts.closeDeadline(deadline) }

    fun invoice(invoice: InvoiceSnapshot) = apply(invoice.firmId, invoice.at) { facts.saveInvoice(invoice) }

    fun week(week: TimeSnapshot) = apply(week.firmId, week.at) { facts.saveWeek(week) }

    fun item(item: ItemSnapshot) = apply(item.firmId, item.at) { facts.saveItem(item) }

    fun request(request: RequestSnapshot) = apply(request.firmId, request.sentAt ?: request.completedAt!!) { facts.saveRequest(request) }

    fun triage(triage: TriageSnapshot) = apply(triage.firmId, triage.at) { facts.saveTriage(triage) }

    fun feedback(feedback: FeedbackSnapshot) = apply(feedback.firmId, feedback.at) { facts.saveFeedback(feedback) }

    fun message(message: MessageSnapshot) = apply(message.firmId, message.at) { facts.saveMessage(message) }

    fun capacity(capacity: CapacitySnapshot) = apply(capacity.firmId, capacity.at) { facts.saveCapacity(capacity) }

    fun timeEntry(entry: TimeEntrySnapshot) = apply(entry.firmId, entry.at) { facts.saveTimeEntry(entry) }

    fun meeting(meeting: MeetingSnapshot) = apply(meeting.firmId, meeting.at) { facts.saveMeeting(meeting) }

    fun membership(
        firmId: UUID,
        membershipId: UUID,
        accountSub: String,
        at: Instant,
    ) = apply(firmId, at) { facts.saveMembership(firmId, membershipId, accountSub) }

    fun absence(absence: AbsenceSnapshot) = apply(absence.firmId, absence.at) { facts.saveAbsence(absence) }

    /** The absence no longer holds; a late or repeated `absence_set` of the same id does not bring it back. */
    fun absenceRemoved(
        firmId: UUID,
        absenceId: UUID,
        membershipId: UUID,
        at: Instant,
    ) = apply(firmId, at) { facts.removeAbsence(firmId, absenceId, membershipId, at) }

    fun searchDoc(doc: SearchDocSnapshot) = apply(doc.firmId, doc.at) { facts.saveSearchDoc(doc) }

    private fun apply(
        firmId: UUID,
        at: Instant,
        write: () -> Unit,
    ) = transactions.inFirm(firmId) {
        write()
        facts.touched(firmId, at)
    }
}
