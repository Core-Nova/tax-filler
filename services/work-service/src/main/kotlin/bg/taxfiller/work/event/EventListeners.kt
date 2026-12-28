package bg.taxfiller.work.event

import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.messaging.ClientAccessChanged
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.CreateFromTemplate
import bg.taxfiller.messaging.CreateTask
import bg.taxfiller.messaging.DocumentReceived
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmInvoiceEvent
import bg.taxfiller.messaging.MemberAbsenceRemoved
import bg.taxfiller.messaging.MemberAbsenceSet
import bg.taxfiller.messaging.MemberDeactivated
import bg.taxfiller.messaging.MemberJoined
import bg.taxfiller.messaging.PortalAccessChanged
import bg.taxfiller.messaging.ProposalSigned
import bg.taxfiller.work.service.AccessEventsService
import bg.taxfiller.work.service.JobFactory
import bg.taxfiller.work.service.JobHolds
import bg.taxfiller.work.service.JobInvoicing
import bg.taxfiller.work.service.MemberStatusService
import bg.taxfiller.work.service.RequestItemService
import bg.taxfiller.work.service.TaskFactory
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.SmartLifecycle

/**
 * identity's `identity.member.joined.v1`, `.deactivated.v1`, `.absence_set.v1` and `.absence_removed.v1` into the
 * member projections. A payload that cannot be read throws, so the consumer retries and finally gives up with a log line naming the subject only.
 */
class MemberEventsListener(
    private val members: MemberStatusService,
    private val json: ObjectMapper,
) {
    fun onJoined(event: Event) {
        val joined = json.readValue(event.data, MemberJoined::class.java)
        members.joined(joined.firmId, joined.memberId, joined.userId, joined.occurredAt)
    }

    fun onAbsenceSet(event: Event) {
        members.absenceSet(json.readValue(event.data, MemberAbsenceSet::class.java))
    }

    fun onAbsenceRemoved(event: Event) {
        members.absenceRemoved(json.readValue(event.data, MemberAbsenceRemoved::class.java))
    }

    fun onDeactivated(event: Event) {
        val deactivated = json.readValue(event.data, MemberDeactivated::class.java)
        members.deactivated(deactivated.firmId, deactivated.userId, deactivated.occurredAt)
    }
}

/**
 * practice-service's events: `practice.client.access_changed.v1` and `practice.portal.access_changed.v1` into the
 * access projection, `practice.proposal.signed.v1` into one job per engagement the signature made.
 */
class PracticeEventsListener(
    private val access: AccessEventsService,
    private val jobs: JobFactory,
    private val json: ObjectMapper,
) {
    fun onClientAccessChanged(event: Event) {
        access.clientAccessChanged(json.readValue(event.data, ClientAccessChanged::class.java))
    }

    fun onPortalAccessChanged(event: Event) {
        access.portalAccessChanged(json.readValue(event.data, PortalAccessChanged::class.java))
    }

    fun onProposalSigned(event: Event) {
        jobs.fromProposal(json.readValue(event.data, ProposalSigned::class.java))
    }
}

/**
 * The work commands: `work.create_from_template` (automations, other services: a job when it names entity and service)
 * and `work.create_task` (conversation-service's triage: a task with the id it names), plus document-service's
 * `document.received` (the request item the firm file is for is marked received with its id).
 */
class WorkCommandListener(
    private val jobs: JobFactory,
    private val tasks: TaskFactory,
    private val requests: RequestItemService,
    private val json: ObjectMapper,
) {
    fun onDocumentReceived(event: Event) {
        requests.documentReceived(json.readValue(event.data, DocumentReceived::class.java))
    }

    fun onCreateFromTemplate(event: Event) {
        jobs.fromTemplate(json.readValue(event.data, CreateFromTemplate::class.java))
    }

    fun onCreateTask(event: Event) {
        tasks.fromCommand(json.readValue(event.data, CreateTask::class.java))
    }
}

/** billing-service's `billing.firm_invoice.issued.v1`: the filed jobs the invoice bills become invoiced. */
class BillingEventsListener(
    private val jobs: JobInvoicing,
    private val holds: JobHolds,
    private val json: ObjectMapper,
) {
    fun onInvoiceIssued(event: Event) {
        jobs.invoiceIssued(json.readValue(event.data, FirmInvoiceEvent::class.java))
    }

    fun onInvoiceOverdue(event: Event) {
        holds.overdue(json.readValue(event.data, FirmInvoiceEvent::class.java), BillingEvents.FIRM_INVOICE_OVERDUE)
    }

    fun onInvoicePaid(event: Event) {
        holds.settled(json.readValue(event.data, FirmInvoiceEvent::class.java), BillingEvents.FIRM_INVOICE_PAID)
    }

    fun onInvoiceCredited(event: Event) {
        holds.settled(json.readValue(event.data, FirmInvoiceEvent::class.java), BillingEvents.FIRM_INVOICE_CREDITED)
    }
}

/** Starts the durable consumers with the application and closes them on shutdown. */
class WorkEventConsumers(
    private val runners: List<ConsumerRunner>,
) : SmartLifecycle {
    override fun start() {
        runners.forEach { it.start() }
    }

    override fun stop() {
        runners.forEach { it.close() }
    }

    override fun isRunning(): Boolean = runners.any { it.running }
}
