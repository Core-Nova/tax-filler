package bg.taxfiller.insights.event

import bg.taxfiller.insights.model.DeadlineSnapshot
import bg.taxfiller.insights.model.FactCodes
import bg.taxfiller.insights.model.InvoiceSnapshot
import bg.taxfiller.insights.model.ItemSnapshot
import bg.taxfiller.insights.model.JobSnapshot
import bg.taxfiller.insights.model.TimeSnapshot
import bg.taxfiller.insights.service.AccessEventsService
import bg.taxfiller.insights.service.FactProjectionService
import bg.taxfiller.insights.service.MemberStatusService
import bg.taxfiller.messaging.AmlFileEvent
import bg.taxfiller.messaging.ApprovalAnswered
import bg.taxfiller.messaging.ApprovalRequested
import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.messaging.ClientAccessChanged
import bg.taxfiller.messaging.ComplianceEvents
import bg.taxfiller.messaging.DeadlineAlert
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmInvoiceEvent
import bg.taxfiller.messaging.JobAssigned
import bg.taxfiller.messaging.JobStatusChanged
import bg.taxfiller.messaging.KepExpiring
import bg.taxfiller.messaging.MemberDeactivated
import bg.taxfiller.messaging.MemberJoined
import bg.taxfiller.messaging.PoaExpiring
import bg.taxfiller.messaging.PortalAccessChanged
import bg.taxfiller.messaging.TimesheetApproved
import bg.taxfiller.messaging.TimesheetSubmitted
import bg.taxfiller.messaging.WorkEvents
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.ZoneId

/**
 * identity's `identity.member.joined.v1` and `identity.member.deactivated.v1` into the member projection. A payload
 * that cannot be read throws, so the consumer retries and finally gives up with a log line naming the subject only.
 */
class MemberEventsListener(
    private val members: MemberStatusService,
    private val json: ObjectMapper,
) {
    fun onJoined(event: Event) {
        val joined = json.readValue(event.data, MemberJoined::class.java)
        members.joined(joined.firmId, joined.userId)
    }

    fun onDeactivated(event: Event) {
        val deactivated = json.readValue(event.data, MemberDeactivated::class.java)
        members.deactivated(deactivated.firmId, deactivated.userId)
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
 * work-service's job, approval, timesheet and (design, not published yet) deadline events into the read models. A job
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

    private fun membersKnown(event: Event): Boolean {
        val tree = json.readTree(event.data)
        return MEMBER_FIELDS.any { tree.has(it) }
    }

    private companion object {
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

/** billing-service's firm invoice events into the invoices' payment states (ids and codes only, never an amount). */
class BillingEventsListener(
    private val facts: FactProjectionService,
    private val json: ObjectMapper,
) {
    fun onInvoiceEvent(event: Event) {
        val invoice = json.readValue(event.data, FirmInvoiceEvent::class.java)
        val status = STATES[event.subject] ?: return
        facts.invoice(InvoiceSnapshot(invoice.firmId, invoice.invoiceId, invoice.clientId, status, invoice.days, invoice.occurredAt))
    }

    private companion object {
        val STATES =
            mapOf(
                BillingEvents.FIRM_INVOICE_ISSUED to FactCodes.INVOICE_ISSUED,
                BillingEvents.FIRM_INVOICE_PAID to FactCodes.INVOICE_PAID,
                BillingEvents.FIRM_INVOICE_OVERDUE to FactCodes.INVOICE_OVERDUE,
                BillingEvents.FIRM_INVOICE_CREDITED to FactCodes.INVOICE_CREDITED,
            )
    }
}
