package bg.taxfiller.billing.service

import bg.taxfiller.billing.event.BillingEventRecorder
import bg.taxfiller.billing.event.InvoiceSearchFacts
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.StoredRecord

/**
 * Tells the search feed (AX12) what an invoice is called: the number it was issued with, and its state. A draft has no
 * number and is never announced. Nothing else of the invoice (lines, totals, notes) leaves the service this way.
 */
object InvoiceSearch {
    fun upsert(
        events: BillingEventRecorder,
        actorId: String?,
        invoice: StoredRecord,
    ) = facts(invoice)?.let { events.searchDocUpserted(actorId, it) }

    fun remove(
        events: BillingEventRecorder,
        actorId: String?,
        invoice: StoredRecord,
    ) = facts(invoice)?.let { events.searchDocRemoved(actorId, it) }

    private fun facts(invoice: StoredRecord): InvoiceSearchFacts? {
        val number =
            invoice.data
                .path(InvoiceKind.NUMBER)
                .takeIf { it.isTextual }
                ?.asText() ?: return null
        val clientId = invoice.clientId ?: return null
        return InvoiceSearchFacts(invoice.firmId, invoice.id, clientId, invoice.status, number)
    }
}
