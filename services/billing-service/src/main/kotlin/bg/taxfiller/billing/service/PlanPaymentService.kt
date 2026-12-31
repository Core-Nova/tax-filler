package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.CheckoutLinkView
import bg.taxfiller.billing.model.CheckoutNotice
import bg.taxfiller.billing.model.CheckoutRequest
import bg.taxfiller.billing.model.FeatureFlags
import bg.taxfiller.billing.model.PaymentNotDueException
import bg.taxfiller.billing.model.PaymentProvider
import bg.taxfiller.billing.model.PaymentProviders
import bg.taxfiller.billing.model.PlanCaller
import bg.taxfiller.billing.model.PlanCheckout
import bg.taxfiller.billing.model.PlanCheckoutNotices
import bg.taxfiller.billing.model.PlanCheckoutStore
import bg.taxfiller.billing.model.PlanPayment
import bg.taxfiller.billing.model.PlanPaymentSettings
import bg.taxfiller.billing.model.PlanPurchase
import bg.taxfiller.billing.model.PlanPurchaseStore
import bg.taxfiller.billing.model.ProviderNotice
import bg.taxfiller.billing.model.ProviderRefundRequest
import bg.taxfiller.billing.model.ProviderUnavailableException
import bg.taxfiller.billing.model.RefundOrder
import bg.taxfiller.billing.model.RefundProvider
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.billing.repository.ProviderEvents
import bg.taxfiller.web.NotFoundException
import org.slf4j.LoggerFactory
import java.time.Clock
import java.util.UUID

/** What paying for plans works with besides the purchases: checkouts, providers, events taken, refunds, the flag. */
data class PlanPaymentParts(
    val checkouts: PlanCheckoutStore,
    val providers: PaymentProviders,
    val seen: ProviderEvents,
    val refunds: RefundProvider,
    val flags: FeatureFlags,
)

/**
 * Paying for a person's plan (V31) through the payment provider's hosted checkout: card data is typed only on the
 * provider's page, never here. While a provider takes plan payments ([PlanPaymentSettings.provider]) a new purchase is
 * `due`; the account holder opens a checkout for its price (`POST /v1/plan-purchases/{id}/checkout`; an open one made
 * within the reuse time is handed out again; nothing due is 409 `payment_not_due`, no provider 404, the provider
 * unreachable 503) and the provider's signed `payment.succeeded` notice marks it `paid` with the provider's reference,
 * once per provider event, in the account's transaction. The amount and currency must be the checkout's (400).
 *
 * A payment that arrives after the person withdrew or ended the contract while nothing was paid is paid back in full at once through the
 * refund port (the person owes nothing for a contract they left); a second payment of a purchase already paid (two
 * checkouts paid) is refunded through the provider straight away. Nothing about the payer is stored or logged.
 */
class PlanPaymentService(
    private val store: PlanPurchaseStore,
    private val transactions: FirmTransactions,
    private val parts: PlanPaymentParts,
    private val settings: PlanPaymentSettings,
    private val clock: Clock,
) : PlanCheckoutNotices {
    /** Whether a purchase is paid for through a provider (false: purchases are only recorded, no checkout exists). */
    fun takesPayment(): Boolean = settings.provider != null

    /** The provider's page to pay purchase [id] of [caller] on, for its price. */
    fun checkout(
        caller: PlanCaller,
        id: UUID,
    ): CheckoutLinkView {
        val providerName = settings.provider ?: throw NotFoundException()
        val holder = caller.holderId
        val since = clock.instant().minus(settings.checkoutReuse)
        val (purchase, reused) =
            transactions.inFirm(holder) {
                val purchase = store.forUpdate(holder, id) ?: throw NotFoundException()
                if (purchase.status != PlanPurchase.ACTIVE || purchase.payment?.status != PlanPayment.DUE) throw PaymentNotDueException()
                purchase to parts.checkouts.openFor(holder, id, since)
            }
        if (reused != null) return CheckoutLinkView(reused.amount, reused.currency, reused.checkoutUrl)
        val provider = parts.providers.of(purchase.payment?.provider ?: providerName) ?: throw ProviderUnavailableException()
        val checkoutId = UUID.randomUUID()
        val started =
            provider.startCheckout(
                CheckoutRequest(checkoutId, purchase.price, purchase.currency, purchase.planKey, settings.returnUrl),
            )
        val checkout =
            PlanCheckout(
                checkoutId,
                holder,
                purchase.id,
                provider.name,
                started.providerRef,
                purchase.price,
                purchase.currency,
                started.url,
                PlanCheckout.OPEN,
                clock.instant(),
            )
        transactions.inFirm(holder) { parts.checkouts.insert(checkout) }
        return CheckoutLinkView(checkout.amount, checkout.currency, checkout.checkoutUrl)
    }

    /** The webhook's notice for a checkout: false when it names no plan checkout. */
    override fun take(
        provider: PaymentProvider,
        notice: CheckoutNotice,
    ): Boolean {
        val found = transactions.withoutFirm { parts.checkouts.forWebhook(notice.checkoutId) } ?: return false
        if (found.provider != provider.name) throw NotFoundException()
        if (!parts.flags.enabled(FeatureFlags.WITHDRAWAL, found.holderId.toString(), emptySet())) throw NotFoundException()
        transactions.inFirm(found.holderId) { paid(provider, found, notice) }
        return true
    }

    private fun paid(
        provider: PaymentProvider,
        found: PlanCheckout,
        notice: CheckoutNotice,
    ) {
        val holder = found.holderId
        if (!parts.seen.firstTime(holder, provider.name, notice.eventId, clock.instant())) return
        if (notice.type != ProviderNotice.SUCCEEDED) return
        val checkout = parts.checkouts.forUpdate(holder, found.id) ?: throw NotFoundException()
        if (notice.currency != checkout.currency) throw ValidationFailedException(CURRENCY, "wrong_currency")
        if (notice.amount.compareTo(checkout.amount) != 0) throw ValidationFailedException(AMOUNT, "wrong_amount")
        val purchase = store.forUpdate(holder, checkout.purchaseId) ?: throw NotFoundException()
        parts.checkouts.markPaid(holder, checkout.id)
        if (purchase.payment?.status != PlanPayment.DUE) {
            refundDuplicate(provider, checkout)
            return
        }
        store.markPaid(purchase.id, checkout.providerRef, notice.paidAt)
        if (purchase.status != PlanPurchase.ACTIVE) {
            val order = RefundOrder(purchase.id, holder, checkout.amount, checkout.currency, provider.name, checkout.providerRef)
            store.refundLatePayment(purchase.id, checkout.amount, parts.refunds.refund(order))
        }
    }

    /** A second payment of a purchase already paid (or with no payment due) goes straight back through the provider. */
    private fun refundDuplicate(
        provider: PaymentProvider,
        checkout: PlanCheckout,
    ) {
        val key = UUID.nameUUIDFromBytes("plan-duplicate:${checkout.id}".toByteArray(Charsets.UTF_8))
        val outcome =
            runCatching { provider.refund(ProviderRefundRequest(key, checkout.providerRef, checkout.amount, checkout.currency)) }
                .getOrNull()
        // ids and outcome only: never an amount or anything the payer typed
        log.warn(
            "a second payment of plan checkout {} was sent back to the provider: {}",
            checkout.id,
            outcome?.outcome ?: "provider_unavailable",
        )
    }

    private companion object {
        val log = LoggerFactory.getLogger(PlanPaymentService::class.java)
        const val CURRENCY = "amount.currency"
        const val AMOUNT = "amount.amount"
    }
}
