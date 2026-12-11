package bg.taxfiller.messaging

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * Events of billing-service's firm invoicing (AX10, contracts/asyncapi/events.yaml): a firm invoice was issued, paid,
 * became overdue or was credited. Stream `BILLING`, subjects `billing.>`, kept 30 days like the other firm events.
 * Ids and codes only: never a name or a line text. The one amount is the issued invoice's [FirmInvoiceEvent.total]
 * (AX12, the firm's own revenue figure for insights-service's reports).
 */
object BillingEvents {
    const val STREAM = "BILLING"
    const val FIRM_INVOICE_ISSUED = "billing.firm_invoice.issued.v1"
    const val FIRM_INVOICE_PAID = "billing.firm_invoice.paid.v1"
    const val FIRM_INVOICE_OVERDUE = "billing.firm_invoice.overdue.v1"
    const val FIRM_INVOICE_CREDITED = "billing.firm_invoice.credited.v1"
    val RETENTION: Duration = Duration.ofDays(30)

    val streamSpec = StreamSpec(STREAM, listOf("billing.>"), RETENTION)
}

/**
 * Payload of every `billing.firm_invoice.*.v1` event: the invoice and its client group. [jobIds] (issued) are the filed
 * jobs its lines bill, which work-service moves to `invoiced`; [creditNoteId] (credited) is the credit note made;
 * [days] (overdue) is how many days past due and [pauseWork] (overdue) whether the firm asks work-service to pause
 * the client's new work until the invoice is paid or credited. Since AX12 the issued event also names the invoice's
 * [total] (a decimal string), its [currency] (`BGN`, `EUR`) and its [dueDate], for insights-service's revenue and
 * aging reports. Fields that do not apply are left out. [actorId] is the member who acted, or null for the system.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class FirmInvoiceEvent(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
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
