package bg.taxfiller.billing.model

import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.math.BigDecimal
import java.time.Instant
import java.util.UUID

// AX10 leftover: refunds of payments the provider took for a firm's invoices, through the provider port.

/**
 * A refund of (part of) a provider payment of an invoice: what goes back ([amount], the invoice's [currency]), where it
 * stands ([status]: `pending` while the provider is asked, then `succeeded` or `failed` with the provider's
 * [failureCode]) and the provider's [providerRef]. [requestedBy] is the member who asked (`act.sub`, else `sub`).
 */
data class PaymentRefund(
    val id: UUID,
    val firmId: UUID,
    val clientId: UUID,
    val invoiceId: UUID,
    val paymentId: UUID,
    val idempotencyKey: UUID,
    val amount: BigDecimal,
    val currency: String,
    val status: String,
    val provider: String,
    val requestedBy: String,
    val createdAt: Instant,
    val providerRef: String? = null,
    val failureCode: String? = null,
    val settledAt: Instant? = null,
) {
    companion object {
        const val PENDING = "pending"
        const val SUCCEEDED = "succeeded"
        const val FAILED = "failed"
    }
}

/** What a partner asks to refund: one payment of the invoice and how much of it, in the invoice's currency. */
data class RefundAsk(
    val paymentId: UUID,
    val amount: BigDecimal,
    val currency: String,
)

/** The outcome of asking the provider, written to a pending refund. */
data class RefundSettlement(
    val status: String,
    val providerRef: String?,
    val failureCode: String?,
    val at: Instant,
)

/** `payment_refund` (V11) and the payments it is checked against; every call runs in the firm's transaction. */
interface PaymentRefundStore {
    fun insert(refund: PaymentRefund)

    fun byKey(
        firmId: UUID,
        idempotencyKey: UUID,
    ): PaymentRefund?

    /** The refunds of [invoiceId], newest first. */
    fun ofInvoice(
        firmId: UUID,
        invoiceId: UUID,
    ): List<PaymentRefund>

    /** Every payment of [invoiceId], whether it settled the invoice or was only kept (paid after it closed). */
    fun paymentsOf(
        firmId: UUID,
        invoiceId: UUID,
    ): List<Payment>

    fun settle(
        firmId: UUID,
        id: UUID,
        settlement: RefundSettlement,
    ): PaymentRefund
}

/** 422 `not_provider_payment`: only a payment the provider took can be refunded through it (a manual one is paid back by hand). */
class NotProviderPaymentException :
    ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, "not_provider_payment", "Only a payment taken online can be refunded here")

/**
 * 422 `refund_too_high`: more than may go back: what the payment was less its refunds, and at most what the invoice
 * no longer needs (all its payments once credited, else what was paid above its total). `refundable` is that limit.
 */
class RefundTooHighException(
    refundable: BigDecimal,
) : ProblemException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        "refund_too_high",
        "The refund is more than may be paid back",
        extensions = mapOf("refundable" to refundable.toPlainString()),
    )
