package bg.taxfiller.billing.service

import bg.taxfiller.billing.event.BillingEventRecorder
import bg.taxfiller.billing.event.NotifyCommand
import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.FeatureFlags
import bg.taxfiller.billing.model.StoredRecord
import bg.taxfiller.billing.repository.PortalDirectory
import bg.taxfiller.messaging.RecipientAudience

/**
 * AF61: when a firm invoice is issued, `notify.requested` with the key `billing.invoice.issued` goes to the portal
 * contacts of the client group whose access holds `pay` (and covers the invoice's entity), audience `contact`. Behind
 * `billing.invoice_notice` (key: the firm); off, nothing is sent. Ids only: no name, no amount, no number. An invoice
 * is issued once (a second `issue` is refused), so the notice goes out once; it is recorded in the issue's transaction.
 */
class InvoiceIssuedNotice(
    private val directory: PortalDirectory,
    private val events: BillingEventRecorder,
    private val flags: FeatureFlags,
) {
    fun send(
        caller: Caller,
        invoice: StoredRecord,
    ) {
        if (!flags.enabled(FeatureFlags.INVOICE_NOTICE, invoice.firmId.toString(), emptySet())) return
        val clientId = invoice.clientId ?: error("an invoice always has a client group")
        val payers = directory.contacts(invoice.firmId, clientId, PaymentService.entityOf(invoice), PAY)
        if (payers.isEmpty()) return
        val refs = mapOf(PaymentService.INVOICE_ID to invoice.id.toString(), PaymentService.CLIENT_ID to clientId.toString())
        events.notifyRequested(caller.eventActorId, NotifyCommand(invoice.firmId, EVENT, payers, refs, RecipientAudience.CONTACT))
    }

    companion object {
        /** The notification key of an issued invoice to the client group's contacts with `pay`. */
        const val EVENT = "billing.invoice.issued"
        private const val PAY = "pay"
    }
}
