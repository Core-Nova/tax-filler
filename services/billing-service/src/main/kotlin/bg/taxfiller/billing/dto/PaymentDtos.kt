package bg.taxfiller.billing.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.Valid
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

// Slice B's schemas of contracts/openapi/billing.yaml: payments, the portal's checkout link and the firm's billing
// settings. Amounts are decimal strings, never floating point; references are bank or provider references, never card data.

/** `PaymentInput`: a payment received outside the portal. */
data class PaymentInput(
    @field:NotNull @field:Valid val amount: MoneyData? = null,
    @field:NotNull val paidOn: LocalDate? = null,
    @field:NotNull @field:Pattern(regexp = "bank_transfer|cash|card|other") val method: String? = null,
    @field:Size(max = 100) val reference: String? = null,
)

/** `Payment`: one payment as the firm sees it; [recordedBy] is a member id or `system` (the provider). */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class PaymentData(
    val id: UUID,
    val invoiceId: UUID,
    val clientId: UUID,
    val amount: MoneyData,
    val paidOn: LocalDate,
    val method: String,
    val source: String,
    val reference: String? = null,
    val recordedBy: String,
    val createdAt: Instant,
)

/** `PaymentPage`: one page of payments, newest first. */
data class PaymentPage(
    val items: List<PaymentData>,
    @get:JsonInclude(JsonInclude.Include.ALWAYS) val nextCursor: String?,
)

/** `GET /v1/payments`: the client group and invoice filters and the page. */
data class PaymentListParams(
    val client: UUID? = null,
    val invoice: UUID? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/portal/invoices`: the page only. */
data class PortalListParams(
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `CheckoutLink`: what is still open and the provider's page to pay it on. */
data class CheckoutLink(
    val amount: MoneyData,
    val checkoutUrl: String,
)

/** `BillingSettings`: the firm's settings; on `PUT` fields left out keep their value and [seriesStarted] is ignored. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class BillingSettingsData(
    @field:Min(0) @field:Max(120) val paymentTermDays: Int? = null,
    val pauseOnOverdue: Boolean? = null,
    @field:Min(0) @field:Max(365) val overdueDays: Int? = null,
    @field:Min(1) @field:Max(9_999_999_999) val firstInvoiceNumber: Long? = null,
    val seriesStarted: Boolean? = null,
    @field:Min(1) @field:Max(30) val debitNoticeDays: Int? = null,
    @field:Valid val issuer: PartyData? = null,
    val vatRegistered: Boolean? = null,
    @field:Size(max = 200) val noVatReason: String? = null,
)

/** `InvoiceTotal`: one invoice's total after its credit notes in its own currency, and what was paid and credited on it so far. */
data class InvoiceTotalData(
    val invoiceId: UUID,
    val total: MoneyData,
    val paid: MoneyData,
    val credited: MoneyData,
)

/** `InvoiceTotalList`: the totals of the invoices asked for that the caller may see. */
data class InvoiceTotalList(
    val items: List<InvoiceTotalData>,
)
