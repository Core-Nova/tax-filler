package bg.taxfiller.billing.event

import bg.taxfiller.messaging.FirmInvoiceEvent
import bg.taxfiller.messaging.OutboxWriter
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.util.UUID

/**
 * What a firm invoice event names: its firm, the invoice and its client group, the filed jobs it bills (issued) and
 * the credit note made for it (credited).
 */
data class InvoiceFacts(
    val firmId: UUID,
    val invoiceId: UUID,
    val clientId: UUID,
    val jobIds: List<UUID>? = null,
    val creditNoteId: UUID? = null,
)

/**
 * Records billing-service's events in the caller's transaction through its outbox; the relay publishes them with the
 * event id as the message id. Ids and codes only: never a line text, a name or an amount. [actorId] is the member who
 * acted (token `act.sub`, else `sub`), or null when the system did.
 */
fun interface BillingEventRecorder {
    /** One `billing.firm_invoice.*.v1` event ([subject], a `BillingEvents` constant) about [invoice]. */
    fun invoice(
        subject: String,
        actorId: String?,
        invoice: InvoiceFacts,
    )
}

class OutboxBillingEventRecorder(
    private val outbox: OutboxWriter,
    private val json: ObjectMapper,
    private val clock: Clock,
) : BillingEventRecorder {
    override fun invoice(
        subject: String,
        actorId: String?,
        invoice: InvoiceFacts,
    ) {
        val id = UUID.randomUUID()
        val payload =
            FirmInvoiceEvent(
                id,
                clock.instant(),
                invoice.firmId,
                actorId,
                invoice.invoiceId,
                invoice.clientId,
                jobIds = invoice.jobIds?.takeIf { it.isNotEmpty() },
                creditNoteId = invoice.creditNoteId,
            )
        outbox.add(id, subject, json.writeValueAsString(payload), clock.instant())
    }
}
