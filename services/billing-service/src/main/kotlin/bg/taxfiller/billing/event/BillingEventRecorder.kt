package bg.taxfiller.billing.event

import bg.taxfiller.messaging.FirmInvoiceEvent
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.NotifyRequested
import bg.taxfiller.messaging.OutboxWriter
import bg.taxfiller.messaging.SearchDocChanged
import bg.taxfiller.messaging.SearchEvents
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.time.LocalDate
import java.util.UUID

/**
 * What a firm invoice event names: its firm, the invoice and its client group, the filed jobs it bills (issued), the
 * credit note made for it (credited), and how many days past due it is and whether the firm pauses the client's new
 * work (overdue). Since AX12 the issued event also names the invoice's due date (a date, never an amount).
 */
data class InvoiceFacts(
    val firmId: UUID,
    val invoiceId: UUID,
    val clientId: UUID,
    val jobIds: List<UUID>? = null,
    val creditNoteId: UUID? = null,
    val days: Int? = null,
    val pauseWork: Boolean? = null,
    val dueDate: LocalDate? = null,
)

/** Subjects of firm invoice events that `libs/messaging` does not name yet (contracts/asyncapi/events.yaml). */
object InvoiceEventSubjects {
    /** AX12: a part payment left the invoice open; ids only, sent again for each further part payment. */
    const val PARTLY_PAID = "billing.firm_invoice.partly_paid.v1"
}

/** One issued invoice or credit note for the search feed (AX12): its [number] is the label, [state] its status code. */
data class InvoiceSearchFacts(
    val firmId: UUID,
    val invoiceId: UUID,
    val clientId: UUID,
    val state: String,
    val number: String,
)

/** A `notify.requested` command: whom to notify ([recipientIds], account ids) by [eventKey], with id [refs] only.
 * [recipientAudience] (V27, `member` or `contact`) is the one audience of all the recipients and must be the key's.
 */
data class NotifyCommand(
    val firmId: UUID,
    val eventKey: String,
    val recipientIds: List<String>,
    val refs: Map<String, String>,
    val recipientAudience: String? = null,
)

/**
 * Records billing-service's events in the caller's transaction through its outbox; the relay publishes them with the
 * event id as the message id. Ids, codes and dates only: never a line text, a name or an amount. [actorId] is the member who
 * acted (token `act.sub`, else `sub`), or null when the system did.
 */
interface BillingEventRecorder {
    /** One `billing.firm_invoice.*.v1` event ([subject], a `BillingEvents` constant) about [invoice]. */
    fun invoice(
        subject: String,
        actorId: String?,
        invoice: InvoiceFacts,
    )

    /** `search.doc.upserted.v1` (AX12): an issued invoice's number and state, as billing shows them unsealed. */
    fun searchDocUpserted(
        actorId: String?,
        doc: InvoiceSearchFacts,
    )

    /** `search.doc.removed.v1`: the invoice is gone; the search forgets its number. */
    fun searchDocRemoved(
        actorId: String?,
        doc: InvoiceSearchFacts,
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
                dueDate = invoice.dueDate,
            )
        outbox.add(id, subject, json.writeValueAsString(payload), clock.instant())
    }

    override fun searchDocUpserted(
        actorId: String?,
        doc: InvoiceSearchFacts,
    ) = searchDoc(SearchEvents.DOC_UPSERTED, actorId, doc, doc.number)

    override fun searchDocRemoved(
        actorId: String?,
        doc: InvoiceSearchFacts,
    ) = searchDoc(SearchEvents.DOC_REMOVED, actorId, doc, null)

    private fun searchDoc(
        subject: String,
        actorId: String?,
        doc: InvoiceSearchFacts,
        label: String?,
    ) {
        val id = UUID.randomUUID()
        val payload =
            SearchDocChanged(
                id,
                clock.instant(),
                doc.firmId,
                actorId,
                DOC_TYPE,
                doc.invoiceId,
                doc.clientId,
                doc.state,
                label?.take(MAX_LABEL),
            )
        outbox.add(id, subject, json.writeValueAsString(payload), clock.instant())
    }

    override fun notifyRequested(
        actorId: String?,
        command: NotifyCommand,
    ) {
        val id = UUID.randomUUID()
        val payload =
            NotifyRequested(
                id,
                clock.instant(),
                command.firmId,
                actorId,
                command.eventKey,
                command.recipientIds,
                command.refs,
                command.recipientAudience,
            )
        outbox.add(id, NotifyContract.REQUESTED, json.writeValueAsString(payload), clock.instant())
    }

    private companion object {
        const val DOC_TYPE = "invoice"
        const val MAX_LABEL = 200
    }
}
