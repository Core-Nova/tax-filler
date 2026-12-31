package bg.taxfiller.billing.client

import bg.taxfiller.billing.model.PaymentProviders
import bg.taxfiller.billing.model.PlanRefund
import bg.taxfiller.billing.model.ProviderRefundRequest
import bg.taxfiller.billing.model.ProviderUnavailableException
import bg.taxfiller.billing.model.RefundOrder
import bg.taxfiller.billing.model.RefundProvider
import java.time.Clock
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * The refund port for a person's plans (V31). A purchase paid through a provider is refunded through that provider, by
 * the means the person paid with (ЗЗП чл. 54 `[verify]`), with an idempotency key made from the purchase (a refund is
 * asked for once per purchase): taken, it is `paid` with the provider's reference and `provider:<name>` as who settled
 * it; refused, `failed` (staff pay it by hand); the provider unreachable, `owed` (staff see it in the waiting list).
 * Anything not paid through a provider (no provider configured, a purchase from before V31) is `owed`, as
 * [ManualRefundProvider] answers.
 */
class ProviderRefundProvider(
    private val providers: PaymentProviders,
    private val clock: Clock,
    private val manual: RefundProvider = ManualRefundProvider(),
) : RefundProvider {
    override fun refund(order: RefundOrder): PlanRefund {
        val reference = order.paymentRef ?: return manual.refund(order)
        val provider = order.provider?.let(providers::of) ?: return manual.refund(order)
        val key = UUID.nameUUIDFromBytes("plan-refund:${order.purchaseId}".toByteArray(Charsets.UTF_8))
        val result =
            try {
                provider.refund(ProviderRefundRequest(key, reference, order.amount, order.currency))
            } catch (_: ProviderUnavailableException) {
                return PlanRefund(PlanRefund.OWED)
            }
        if (!result.succeeded) return PlanRefund(PlanRefund.FAILED)
        // to the microsecond the database keeps, so a repeated request answers the same time
        val paidAt = clock.instant().truncatedTo(ChronoUnit.MICROS)
        return PlanRefund(PlanRefund.PAID, paidAt, result.providerRef.takeIf(REFERENCE::matches), "$SETTLED_BY${provider.name}")
    }

    private companion object {
        /** The shape `plan_purchase.refund_reference` takes; a longer or odd reference is not stored. */
        val REFERENCE = Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")
        const val SETTLED_BY = "provider:"
    }
}
