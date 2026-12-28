package bg.taxfiller.insights.event

import bg.taxfiller.insights.model.AbsenceSnapshot
import bg.taxfiller.insights.model.CapacitySnapshot
import bg.taxfiller.insights.model.DeadlineSnapshot
import bg.taxfiller.insights.model.FactCodes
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
import bg.taxfiller.insights.service.AccessEventsService
import bg.taxfiller.insights.service.FactProjectionService
import bg.taxfiller.insights.service.MemberStatusService
import bg.taxfiller.messaging.AmlFileEvent
import bg.taxfiller.messaging.ApprovalAnswered
import bg.taxfiller.messaging.ApprovalRequested
import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.messaging.CapacityChanged
import bg.taxfiller.messaging.ClientAccessChanged
import bg.taxfiller.messaging.ComplianceEvents
import bg.taxfiller.messaging.DeadlineAlert
import bg.taxfiller.messaging.DeadlineClosed
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FeedbackRated
import bg.taxfiller.messaging.FirmInvoiceEvent
import bg.taxfiller.messaging.JobAssigned
import bg.taxfiller.messaging.JobPlanned
import bg.taxfiller.messaging.JobStatusChanged
import bg.taxfiller.messaging.KepExpiring
import bg.taxfiller.messaging.MeetingChanged
import bg.taxfiller.messaging.MemberAbsenceRemoved
import bg.taxfiller.messaging.MemberAbsenceSet
import bg.taxfiller.messaging.MemberDeactivated
import bg.taxfiller.messaging.MemberJoined
import bg.taxfiller.messaging.MessageReceived
import bg.taxfiller.messaging.PoaExpiring
import bg.taxfiller.messaging.PortalAccessChanged
import bg.taxfiller.messaging.ReplySent
import bg.taxfiller.messaging.RequestCompleted
import bg.taxfiller.messaging.RequestSent
import bg.taxfiller.messaging.SearchDocChanged
import bg.taxfiller.messaging.TimeEntryChanged
import bg.taxfiller.messaging.TimesheetApproved
import bg.taxfiller.messaging.TimesheetSubmitted
import bg.taxfiller.messaging.TriageItemChanged
import bg.taxfiller.messaging.TriageItemCreated
import bg.taxfiller.messaging.WorkEvents
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.ZoneId

/**
 * identity's `identity.member.joined.v1` and `identity.member.deactivated.v1` into the member projection. A payload
 * that cannot be read throws, so the consumer retries and finally gives up with a log line naming the subject only.
 */
class MemberEventsListener(
    private val members: MemberStatusService,
    private val facts: FactProjectionService,
    private val json: ObjectMapper,
) {
    fun onJoined(event: Event) {
        val joined = json.readValue(event.data, MemberJoined::class.java)
        members.joined(joined.firmId, joined.userId, joined.occurredAt)
        facts.membership(joined.firmId, joined.memberId, joined.userId.toString(), joined.occurredAt)
    }

    /** `identity.member.absence_set.v1`: the days a membership is away (planner and capacity), never a reason. */
    fun onAbsenceSet(event: Event) {
        val away = json.readValue(event.data, MemberAbsenceSet::class.java)
        facts.absence(AbsenceSnapshot(away.firmId, away.absenceId, away.memberId, away.fromDate, away.toDate, away.occurredAt))
    }

    /** `identity.member.absence_removed.v1`: the days count as working days again. */
    fun onAbsenceRemoved(event: Event) {
        val removed = json.readValue(event.data, MemberAbsenceRemoved::class.java)
        facts.absenceRemoved(removed.firmId, removed.absenceId, removed.memberId, removed.occurredAt)
    }

    fun onDeactivated(event: Event) {
        val deactivated = json.readValue(event.data, MemberDeactivated::class.java)
        members.deactivated(deactivated.firmId, deactivated.userId, deactivated.occurredAt)
    }
}

/**
 * practice-service's events: client and portal access into the access projection, and (design, not published yet)
 * expiring powers of attorney and КЕП into the day's items.
 */
class PracticeEventsListener(
    private val access: AccessEventsService,
    private val facts: FactProjectionService,
    private val json: ObjectMapper,
) {
    fun onClientAccessChanged(event: Event) {
        access.clientAccessChanged(json.readValue(event.data, ClientAccessChanged::class.java))
    }

    fun onPortalAccessChanged(event: Event) {
        access.portalAccessChanged(json.readValue(event.data, PortalAccessChanged::class.java))
    }

    fun onPoaExpiring(event: Event) {
        val poa = json.readValue(event.data, PoaExpiring::class.java)
        facts.item(
            ItemSnapshot(poa.firmId, FactCodes.KIND_POA, poa.poaId, poa.clientId, null, FactCodes.EXPIRING, poa.expiresOn, poa.occurredAt),
        )
    }

    fun onKepExpiring(event: Event) {
        val kep = json.readValue(event.data, KepExpiring::class.java)
        facts.item(
            ItemSnapshot(kep.firmId, FactCodes.KIND_KEP, kep.kepId, kep.clientId, null, FactCodes.EXPIRING, kep.expiresOn, kep.occurredAt),
        )
    }
}

/**
 * work-service's job, approval, timesheet and deadline events into the read models. A job
 * event from before AX12 names neither preparer, reviewer nor due date: the job's row then keeps what it had.
 */
class WorkEventsListener(
    private val facts: FactProjectionService,
    private val json: ObjectMapper,
    private val zone: ZoneId,
) {
    fun onJobStatusChanged(event: Event) {
        val moved = json.readValue(event.data, JobStatusChanged::class.java)
        val known = membersKnown(event)
        facts.job(
            JobSnapshot(
                moved.firmId,
                moved.jobId,
                moved.clientId,
                moved.to,
                moved.preparerId,
                moved.reviewerId,
                moved.due,
                known,
                moved.occurredAt,
                filedOn = if (moved.to == FILED) moved.occurredAt.atZone(zone).toLocalDate() else null,
            ),
        )
    }

    /** `work.job.planned.v1` (AX12): a new job, or its due date or budget changed. */
    fun onJobPlanned(event: Event) {
        val planned = json.readValue(event.data, JobPlanned::class.java)
        facts.job(
            JobSnapshot(
                planned.firmId,
                planned.jobId,
                planned.clientId,
                planned.status.ifBlank { null },
                planned.preparerId,
                planned.reviewerId,
                planned.due,
                true,
                planned.occurredAt,
                budgetHours = planned.budgetHours,
                budgetKnown = true,
            ),
        )
    }

    /** `work.time_entry.changed.v1` (AX12): one entry's day, minutes and billable, or that it was deleted. */
    fun onTimeEntryChanged(event: Event) {
        val entry = json.readValue(event.data, TimeEntryChanged::class.java)
        facts.timeEntry(
            TimeEntrySnapshot(
                entry.firmId,
                entry.timeEntryId,
                entry.memberId,
                entry.date,
                entry.minutes,
                entry.billable,
                entry.jobId,
                entry.clientId,
                entry.deleted,
                entry.occurredAt,
            ),
        )
    }

    /** `work.capacity.changed.v1` (AF36): a member's weekly hours, or the firm's default, set or taken away. */
    fun onCapacityChanged(event: Event) {
        val changed = json.readValue(event.data, CapacityChanged::class.java)
        facts.capacity(CapacitySnapshot(changed.firmId, changed.memberId, changed.weeklyHours, changed.occurredAt))
    }

    /**
     * `work.meeting.changed.v1`: a meeting booked, moved, cancelled or deleted: its client group, host, start, end and
     * status. The event names no participants, so the host is the only member the meeting is shown to.
     */
    fun onMeetingChanged(event: Event) {
        val meeting = json.readValue(event.data, MeetingChanged::class.java)
        facts.meeting(
            MeetingSnapshot(
                meeting.firmId,
                meeting.meetingId,
                meeting.clientId,
                meeting.hostId,
                meeting.start,
                meeting.end,
                meeting.status,
                meeting.deleted,
                meeting.occurredAt,
            ),
        )
    }

    fun onJobAssigned(event: Event) {
        val assigned = json.readValue(event.data, JobAssigned::class.java)
        facts.job(
            JobSnapshot(
                assigned.firmId,
                assigned.jobId,
                assigned.clientId,
                assigned.status,
                assigned.preparerId,
                assigned.reviewerId,
                assigned.due,
                membersKnown(event),
                assigned.occurredAt,
            ),
        )
    }

    fun onApprovalRequested(event: Event) {
        val asked = json.readValue(event.data, ApprovalRequested::class.java)
        val item =
            ItemSnapshot(
                asked.firmId,
                FactCodes.KIND_APPROVAL,
                asked.approvalId,
                asked.clientId,
                asked.actorId,
                FactCodes.APPROVAL_REQUESTED,
                null,
                asked.occurredAt,
            )
        facts.item(item)
    }

    fun onApprovalAnswered(event: Event) {
        val answered = json.readValue(event.data, ApprovalAnswered::class.java)
        val item =
            ItemSnapshot(
                answered.firmId,
                FactCodes.KIND_APPROVAL,
                answered.approvalId,
                answered.clientId,
                null,
                answered.answer,
                null,
                answered.occurredAt,
            )
        facts.item(item)
    }

    fun onTimesheetSubmitted(event: Event) {
        val week = json.readValue(event.data, TimesheetSubmitted::class.java)
        facts.week(TimeSnapshot(week.firmId, week.memberId.toString(), week.week, FactCodes.WEEK_SUBMITTED, week.minutes, week.occurredAt))
    }

    fun onTimesheetApproved(event: Event) {
        val week = json.readValue(event.data, TimesheetApproved::class.java)
        facts.week(TimeSnapshot(week.firmId, week.memberId.toString(), week.week, FactCodes.WEEK_APPROVED, week.minutes, week.occurredAt))
    }

    /** `work.deadline.due_soon.v1` ([DeadlineAlert.days] left) and `work.deadline.missed.v1` (days late). */
    fun onDeadline(event: Event) {
        val alert = json.readValue(event.data, DeadlineAlert::class.java)
        val missed = event.subject == WorkEvents.DEADLINE_MISSED
        val day = alert.occurredAt.atZone(zone).toLocalDate()
        val due = if (missed) day.minusDays(alert.days.toLong()) else day.plusDays(alert.days.toLong())
        val state = if (missed) FactCodes.DEADLINE_MISSED else FactCodes.DEADLINE_DUE_SOON
        facts.deadline(
            DeadlineSnapshot(alert.firmId, alert.deadlineId, alert.jobId, alert.clientId, state, alert.days, due, alert.occurredAt),
        )
    }

    /** `work.deadline.closed.v1`: a deadline warned about is met, deleted or has another date; reports stop counting it. */
    fun onDeadlineClosed(event: Event) {
        val closed = json.readValue(event.data, DeadlineClosed::class.java)
        val day = closed.occurredAt.atZone(zone).toLocalDate()
        facts.deadlineClosed(
            DeadlineSnapshot(
                closed.firmId,
                closed.deadlineId,
                closed.jobId,
                closed.clientId,
                FactCodes.DEADLINE_CLOSED,
                0,
                day,
                closed.occurredAt,
            ),
        )
    }

    /** `work.request.sent.v1` (a document request made or reopened): the client group is waiting from then on. */
    fun onRequestSent(event: Event) {
        val sent = json.readValue(event.data, RequestSent::class.java)
        facts.request(RequestSnapshot(sent.firmId, sent.requestId, sent.clientId, sent.occurredAt, null))
    }

    /** `work.request.completed.v1`: every item is in; a later reopening (a newer sent event) makes it wait again. */
    fun onRequestCompleted(event: Event) {
        val done = json.readValue(event.data, RequestCompleted::class.java)
        facts.request(RequestSnapshot(done.firmId, done.requestId, done.clientId, null, done.occurredAt))
    }

    private fun membersKnown(event: Event): Boolean {
        val tree = json.readTree(event.data)
        return MEMBER_FIELDS.any { tree.has(it) }
    }

    private companion object {
        const val FILED = "filed"
        val MEMBER_FIELDS = listOf("preparerId", "reviewerId", "due")
    }
}

/** compliance-service's AML file events into the day's items (the file's state; due while submitted or for re-review). */
class ComplianceEventsListener(
    private val facts: FactProjectionService,
    private val json: ObjectMapper,
) {
    fun onAmlEvent(event: Event) {
        val file = json.readValue(event.data, AmlFileEvent::class.java)
        val state = STATES[event.subject] ?: return
        facts.item(ItemSnapshot(file.firmId, FactCodes.KIND_AML, file.amlFileId, file.clientId, null, state, null, file.occurredAt))
    }

    private companion object {
        val STATES =
            mapOf(
                ComplianceEvents.AML_SUBMITTED to FactCodes.AML_SUBMITTED,
                ComplianceEvents.AML_HIGH_RISK to FactCodes.AML_HIGH_RISK,
                ComplianceEvents.AML_APPROVED to FactCodes.AML_APPROVED,
                ComplianceEvents.AML_REREVIEW_DUE to FactCodes.AML_REREVIEW_DUE,
            )
    }
}

/** billing-service's firm invoice events into the invoices' payment states (ids, codes and dates only, never an amount). */
class BillingEventsListener(
    private val facts: FactProjectionService,
    private val json: ObjectMapper,
    private val zone: ZoneId,
) {
    fun onInvoiceEvent(event: Event) {
        val invoice = json.readValue(event.data, FirmInvoiceEvent::class.java)
        val status = STATES[event.subject] ?: return
        val day = invoice.occurredAt.atZone(zone).toLocalDate()
        facts.invoice(
            InvoiceSnapshot(
                invoice.firmId,
                invoice.invoiceId,
                invoice.clientId,
                status,
                invoice.days,
                invoice.occurredAt,
                dueDate = invoice.dueDate,
                issuedOn = day.takeIf { status == FactCodes.INVOICE_ISSUED },
                paidOn = day.takeIf { status == FactCodes.INVOICE_PAID },
            ),
        )
    }

    companion object {
        /** `billing.firm_invoice.partly_paid.v1` (AX12), not yet named in `libs/messaging`: ids only, no amount. */
        const val PARTLY_PAID_SUBJECT = "billing.firm_invoice.partly_paid.v1"

        private val STATES =
            mapOf(
                BillingEvents.FIRM_INVOICE_ISSUED to FactCodes.INVOICE_ISSUED,
                PARTLY_PAID_SUBJECT to FactCodes.INVOICE_PARTLY_PAID,
                BillingEvents.FIRM_INVOICE_PAID to FactCodes.INVOICE_PAID,
                BillingEvents.FIRM_INVOICE_OVERDUE to FactCodes.INVOICE_OVERDUE,
                BillingEvents.FIRM_INVOICE_CREDITED to FactCodes.INVOICE_CREDITED,
            )
    }
}

/**
 * conversation-service's triage events (AX12): a new item (unassigned, `new`) and every change of its status,
 * assignee or client group, into the day's items (kind `triage`, member = the assignee). AF26: a client's message that
 * arrived and a member's reply, for the reply-times report.
 */
class ConversationEventsListener(
    private val facts: FactProjectionService,
    private val json: ObjectMapper,
) {
    fun onTriageCreated(event: Event) {
        val item = json.readValue(event.data, TriageItemCreated::class.java)
        facts.item(ItemSnapshot(item.firmId, FactCodes.KIND_TRIAGE, item.itemId, null, null, FactCodes.TRIAGE_NEW, null, item.occurredAt))
        facts.triage(TriageSnapshot(item.firmId, item.itemId, true, FactCodes.TRIAGE_NEW, null, null, item.occurredAt))
    }

    /** `conversation.feedback.rated.v1` (AF43): a client's rating; a later one for the same request replaces the score. */
    fun onFeedbackRated(event: Event) {
        val rated = json.readValue(event.data, FeedbackRated::class.java)
        facts.feedback(
            FeedbackSnapshot(rated.firmId, rated.feedbackId, rated.clientId, rated.memberId, rated.kind, rated.score, rated.occurredAt),
        )
    }

    /** `conversation.message.received.v1` (AF26): a client's message, by e-mail or in the chat. */
    fun onMessageReceived(event: Event) {
        val message = json.readValue(event.data, MessageReceived::class.java)
        facts.message(
            MessageSnapshot(message.firmId, message.messageId, message.threadId, message.clientId, false, null, message.occurredAt),
        )
    }

    /** `conversation.reply.sent.v1` (AF26): a member answered the thread. */
    fun onReplySent(event: Event) {
        val reply = json.readValue(event.data, ReplySent::class.java)
        facts.message(
            MessageSnapshot(reply.firmId, reply.messageId, reply.threadId, reply.clientId, true, reply.authorId, reply.occurredAt),
        )
    }

    fun onTriageChanged(event: Event) {
        val item = json.readValue(event.data, TriageItemChanged::class.java)
        facts.item(
            ItemSnapshot(
                item.firmId,
                FactCodes.KIND_TRIAGE,
                item.itemId,
                item.clientId,
                item.assigneeId,
                item.status,
                null,
                item.occurredAt,
            ),
        )
        facts.triage(TriageSnapshot(item.firmId, item.itemId, false, item.status, item.assigneeId, item.clientId, item.occurredAt))
    }
}

/**
 * The search feed (AX12): a record's label as its source shows it unsealed, or (removed) that it is gone. A label
 * longer than the index keeps (200 characters) is cut, an unknown type ignored.
 */
class SearchEventsListener(
    private val facts: FactProjectionService,
    private val json: ObjectMapper,
) {
    fun onDocUpserted(event: Event) {
        val doc = json.readValue(event.data, SearchDocChanged::class.java)
        val label =
            doc.label
                ?.trim()
                ?.take(MAX_LABEL)
                ?.ifEmpty { null } ?: return
        if (doc.docType !in TYPES) return
        facts.searchDoc(SearchDocSnapshot(doc.firmId, doc.docType, doc.docId, doc.clientId, doc.state, label, doc.occurredAt))
    }

    fun onDocRemoved(event: Event) {
        val doc = json.readValue(event.data, SearchDocChanged::class.java)
        if (doc.docType !in TYPES) return
        facts.searchDoc(SearchDocSnapshot(doc.firmId, doc.docType, doc.docId, doc.clientId, null, null, doc.occurredAt))
    }

    companion object {
        const val MAX_LABEL = 200
        val TYPES = setOf("client", "entity", "person", "job", "file", "invoice", "thread")
    }
}
