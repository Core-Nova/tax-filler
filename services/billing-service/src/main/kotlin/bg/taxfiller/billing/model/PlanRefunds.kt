package bg.taxfiller.billing.model

import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.math.BigDecimal
import java.time.Instant
import java.util.UUID

// V31: paying back the refund of a withdrawal (ЗЗП чл. 54 [verify]: within 14 days, by the means the person paid with).

/**
 * Where paying back a refund stands: `owed` (recorded, not yet paid), `paid` (with when, the payment's [reference] and
 * who recorded it) or `failed` (the provider refused it; to be paid by hand).
 */
data class PlanRefund(
    val status: String,
    val paidAt: Instant? = null,
    val reference: String? = null,
    val settledBy: String? = null,
) {
    companion object {
        const val OWED = "owed"
        const val PAID = "paid"
        const val FAILED = "failed"

        /** The states of a refund that still has to be paid back. */
        val WAITING = setOf(OWED, FAILED)

        /** A V14 row has no status: its refund was recorded and nothing paid it. */
        val LEGACY_OWED = PlanRefund(OWED)
    }
}

/**
 * What to pay back: the purchase, its account, the amount (decimal, 2 places) and its currency; and, when the price was
 * paid through a provider (V31), that [provider] and its reference of the payment ([paymentRef]). Without them the
 * refund is paid back by hand.
 */
data class RefundOrder(
    val purchaseId: UUID,
    val holderId: UUID,
    val amount: BigDecimal,
    val currency: String,
    val provider: String? = null,
    val paymentRef: String? = null,
)

/**
 * The payment provider's refund port (V31). Asked once per withdrawal with a refund above 0, inside the withdrawal's
 * transaction; it answers where the refund stands. A purchase paid through a provider is refunded through that provider
 * (`ProviderRefundProvider`, V31); anything else is recorded as owed, to be paid by hand (`ManualRefundProvider`).
 */
fun interface RefundProvider {
    fun refund(order: RefundOrder): PlanRefund
}

/**
 * One page of purchases for staff (V40): the purchases and the opaque cursor of the next page (null on the last).
 * Ids, amounts, currency, dates and statuses are all the staff routes answer from them.
 */
data class StaffPurchasePage(
    val items: List<PlanPurchase>,
    val nextCursor: String?,
)

/** 409 `no_refund_owed` (V31): the purchase has no refund waiting to be paid (none was due, or it is paid). */
class NoRefundOwedException : ProblemException(HttpStatus.CONFLICT, "no_refund_owed", "This purchase has no refund waiting to be paid")
