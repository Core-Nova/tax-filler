package bg.taxfiller.billing.model

import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.math.BigDecimal
import java.time.Duration
import java.time.Instant
import java.util.UUID

// V31: paying for a person's plan through the payment provider's hosted checkout (no card data reaches the service),
// while a provider takes plan payments (`taxfiller.billing.plans.payment-provider`; none: no payment is taken here).

/**
 * Where paying for a purchase stands: `due` until the provider's signed notice says it was paid, then `paid` with when
 * ([paidAt]) and the provider's reference of the payment ([reference], what a refund names). [provider] is the
 * provider the purchase is paid through.
 */
data class PlanPayment(
    val status: String,
    val provider: String,
    val paidAt: Instant? = null,
    val reference: String? = null,
) {
    val isPaid: Boolean get() = status == PAID

    companion object {
        const val DUE = "due"
        const val PAID = "paid"
    }
}

/** How plan payments are taken here: the provider (null: none, no payment is taken), where its page sends the payer back, reuse. */
data class PlanPaymentSettings(
    val provider: String?,
    val returnUrl: String,
    val checkoutReuse: Duration,
)

/** A checkout opened with the provider for a purchase's price: `open`, then `paid` (or `closed` when it is no longer needed). */
data class PlanCheckout(
    val id: UUID,
    val holderId: UUID,
    val purchaseId: UUID,
    val provider: String,
    val providerRef: String,
    val amount: BigDecimal,
    val currency: String,
    val checkoutUrl: String,
    val status: String,
    val createdAt: Instant,
) {
    companion object {
        const val OPEN = "open"
        const val PAID = "paid"
    }
}

/** `plan_checkout` (V11); every call except [forWebhook] runs in a transaction that bound the account. */
interface PlanCheckoutStore {
    fun insert(checkout: PlanCheckout)

    /** An open checkout of purchase [purchaseId] made at or after [since], to hand out again. */
    fun openFor(
        holderId: UUID,
        purchaseId: UUID,
        since: Instant,
    ): PlanCheckout?

    /** The checkout [id] with no account bound, for the webhook (the select-only policy on `app.checkout_id`). */
    fun forWebhook(id: UUID): PlanCheckout?

    fun forUpdate(
        holderId: UUID,
        id: UUID,
    ): PlanCheckout?

    fun markPaid(
        holderId: UUID,
        id: UUID,
    )
}

/**
 * The webhook's way to a plan checkout (V31): true when the checkout the notice names is a plan's (and was taken, or
 * was a repeat), false when no plan checkout has that id (the webhook then answers 404).
 */
fun interface PlanCheckoutNotices {
    fun take(
        provider: PaymentProvider,
        notice: CheckoutNotice,
    ): Boolean

    companion object {
        /** No plan payments: every notice is someone else's. */
        val NONE = PlanCheckoutNotices { _, _ -> false }
    }
}

/** 409 `payment_not_due` (V31): the purchase has nothing to pay (paid already, withdrawn, or no payment is taken for it). */
class PaymentNotDueException : ProblemException(HttpStatus.CONFLICT, "payment_not_due", "Nothing is due on this purchase")
