package bg.taxfiller.billing.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.Valid
import jakarta.validation.constraints.NotNull
import java.time.Instant
import java.util.UUID

// AX10 leftover and V31 schemas of contracts/openapi/billing.yaml: refunds of provider payments of a firm invoice, and a
// person's plan payment. Amounts are decimal strings; references are the provider's, never card data.

/** `PaymentRefundInput`: one provider payment of the invoice and how much of it goes back. */
data class PaymentRefundInput(
    @field:NotNull val paymentId: UUID? = null,
    @field:NotNull @field:Valid val amount: MoneyData? = null,
)

/** `PaymentRefund`: a refund and where it stands. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class PaymentRefundData(
    val id: UUID,
    val invoiceId: UUID,
    val paymentId: UUID,
    val amount: MoneyData,
    val status: String,
    val failureCode: String? = null,
    val providerRef: String? = null,
    val requestedBy: String,
    val createdAt: Instant,
    val settledAt: Instant? = null,
)

/** `PaymentRefundList`: an invoice's refunds, newest first. */
data class PaymentRefundList(
    val items: List<PaymentRefundData>,
)
