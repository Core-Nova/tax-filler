package bg.taxfiller.billing.event

import bg.taxfiller.messaging.FirmInvoiceEvent
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.NotifyRequested
import bg.taxfiller.messaging.OutboxWriter
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.time.LocalDate
import java.util.UUID

/**
 * What a firm invoice event names: its firm, the invoice and its client group, the filed jobs it bills (issued), the
 * credit note made for it (credited), and how many days past due it is and whether the firm pauses the client's new
 * work (overdue). Since AX12 the issued event also names the invoice's total (decimal string), currency and due date.
 */
data class InvoiceFacts(
    val firmId: UUID,
    val invoiceId: UUID,
    val clientId: UUID,
    val jobIds: List<UUID>? = null,
    val creditNoteId: UUID? = null,
    val days: Int? = null,
    val pauseWork: Boolean? = null,
    val total: String? = null,
    val currency: String? = null,
    val dueDate: LocalDate? = null,
)

/** A `notify.requested` command: whom to notify ([recipientIds], account ids) by [eventKey], with id [refs] only. */
data class NotifyCommand(
    val firmId: UUID,
    val eventKey: String,
    val recipientIds: List<String>,
    val refs: Map<String, String>,
)

/**
 * Records billing-service's events in the caller's transaction through its outbox; the relay publishes them with the
 * event id as the message id. Ids and codes only: never a line text or a name; the one amount is the issued invoice's
 * total (AX12). [actorId] is the member who
 * acted (token `act.sub`, else `sub`), or null when the system did.
 */
interface BillingEventRecorder {
    /** One `billing.firm_invoice.*.v1` event ([subject], a `BillingEvents` constant) about [invoice]. */
    fun invoice(
        subject: String,
        actorId: String?,
        invoice: InvoiceFacts,
    )

    /** The command `notify.requested` (a payment reminder, an overdue invoice). */
    fun notifyRequested(
        actorId: String?,
        command: NotifyCommand,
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
                days = invoice.days,
                pauseWork = invoice.pauseWork,
                total = invoice.total,
                currency = invoice.currency,
                dueDate = invoice.dueDate,
            )
        outbox.add(id, subject, json.writeValueAsString(payload), clock.instant())
    }

    override fun notifyRequested(
        actorId: String?,
        command: NotifyCommand,
    ) {
        val id = UUID.randomUUID()
        val payload = NotifyRequested(id, clock.instant(), command.firmId, actorId, command.eventKey, command.recipientIds, command.refs)
        outbox.add(id, NotifyContract.REQUESTED, json.writeValueAsString(payload), clock.instant())
    }
}
