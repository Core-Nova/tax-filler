package bg.taxfiller.billing.service

import bg.taxfiller.billing.event.BillingEventRecorder
import bg.taxfiller.billing.event.InvoiceFacts
import bg.taxfiller.billing.event.NotifyCommand
import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.FirmSettings
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.StoredRecord
import bg.taxfiller.billing.model.SweptInvoice
import bg.taxfiller.billing.model.TransitionContext
import bg.taxfiller.billing.repository.OverdueSweepReader
import bg.taxfiller.billing.repository.PortalDirectory
import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.messaging.RecipientAudience
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.UUID

/** What the overdue sweep reads besides the invoices: what is due, the firms' settings, contacts and members, the events. */
data class OverdueParts(
    val found: OverdueSweepReader,
    val settings: FirmSettings,
    val directory: PortalDirectory,
    val events: BillingEventRecorder,
)

/**
 * The overdue sweep: an issued or part paid invoice still unpaid the firm's `overdueDays` after its due date (Europe/
 * Sofia days) becomes `overdue` by the system, once: a history line `system`, `billing.firm_invoice.overdue.v1` with the
 * days past due and `pauseWork` (the firm's `pauseOnOverdue`, which work-service follows), and `notify.requested` to the
 * client group's portal contacts (`billing.invoice.overdue`) and to the member who issued it unless identity
 * deactivated them (`billing.invoice.overdue_lead`; billing-service keeps no copy of the client's lead, so the issuer
 * stands in). Ids only. The due invoices are found across firms through the sweep's read-only policy; each is then
 * changed in a transaction bound to its own firm.
 */
class OverdueSweepService(
    core: RecordCore,
    private val parts: OverdueParts,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val clock = core.clock

    /** One pass over at most [limit] invoices; returns how many became overdue. */
    fun runOnce(limit: Int): Int {
        val today = LocalDate.now(clock.withZone(SOFIA))
        val due = transactions.withoutFirm { parts.found.overdue(today, limit) }
        return due.count { transactions.inFirm(it.firmId) { markOverdue(it, today) } }
    }

    private fun markOverdue(
        swept: SweptInvoice,
        today: LocalDate,
    ): Boolean {
        val invoice = store.reader.findForUpdate(InvoiceKind.table, swept.firmId, swept.id)?.let(store.rows::toModel) ?: return false
        val dueDate = dueDateOf(invoice) ?: return false
        val settings = parts.settings.of(swept.firmId)
        val payable = invoice.status == InvoiceKind.ISSUED || invoice.status == InvoiceKind.PARTIAL
        if (!payable || InvoiceKind.isCreditNote(invoice) || !today.isAfter(dueDate.plusDays(settings.overdueDays.toLong()))) return false
        val system = Caller.system(swept.firmId)
        InvoiceKind.machine.move(invoice.status, InvoiceKind.OVERDUE, TransitionContext(system, invoice, emptyMap()))
        val now = clock.instant()
        val updated = invoice.copy(version = invoice.version + 1, status = InvoiceKind.OVERDUE, updatedAt = now)
        store.writer.update(InvoiceKind.table, store.rows.toRow(updated))
        val line = HistoryLine(now, system.actorId, HistoryKind.TRANSITION, from = invoice.status, to = InvoiceKind.OVERDUE)
        store.activity.add(RecordRef(swept.firmId, InvoiceKind.type, invoice.id), line)
        val clientId = invoice.clientId ?: error("an invoice always has a client group")
        val days = ChronoUnit.DAYS.between(dueDate, today).toInt()
        val facts = InvoiceFacts(swept.firmId, invoice.id, clientId, days = days, pauseWork = settings.pauseOnOverdue)
        parts.events.invoice(BillingEvents.FIRM_INVOICE_OVERDUE, null, facts)
        InvoiceSearch.upsert(parts.events, null, updated)
        notify(invoice, clientId)
        return true
    }

    private fun notify(
        invoice: StoredRecord,
        clientId: UUID,
    ) {
        val firmId = invoice.firmId
        val refs = mapOf(PaymentService.INVOICE_ID to invoice.id.toString(), PaymentService.CLIENT_ID to clientId.toString())
        val contacts = parts.directory.contacts(firmId, clientId, PaymentService.entityOf(invoice))
        if (contacts.isNotEmpty()) {
            parts.events.notifyRequested(
                null,
                NotifyCommand(firmId, OVERDUE_EVENT, contacts, refs, RecipientAudience.CONTACT),
            )
        }
        val issuer =
            invoice.data
                .path(InvoiceKind.ISSUED_BY)
                .takeIf { it.isTextual }
                ?.asText()
                ?.takeIf { runCatching { UUID.fromString(it) }.isSuccess }
        val leads = listOfNotNull(issuer) - parts.directory.inactiveAmong(firmId, listOfNotNull(issuer))
        if (leads.isNotEmpty()) {
            parts.events.notifyRequested(
                null,
                NotifyCommand(firmId, OVERDUE_LEAD_EVENT, leads, refs, RecipientAudience.MEMBER),
            )
        }
    }

    private fun dueDateOf(invoice: StoredRecord): LocalDate? =
        invoice.data
            .path(InvoiceKind.DUE_DATE)
            .takeIf { it.isTextual }
            ?.let { runCatching { LocalDate.parse(it.asText()) }.getOrNull() }

    companion object {
        /** The notification key of an overdue invoice to the client group's portal contacts. */
        const val OVERDUE_EVENT = "billing.invoice.overdue"

        /** The notification key of an overdue invoice to the member who issued it. */
        const val OVERDUE_LEAD_EVENT = "billing.invoice.overdue_lead"
        private val SOFIA: ZoneId = ZoneId.of("Europe/Sofia")
    }
}
