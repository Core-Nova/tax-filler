package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.ChargeNotice
import bg.taxfiller.billing.model.Checkout
import bg.taxfiller.billing.model.CheckoutNotice
import bg.taxfiller.billing.model.FeatureFlags
import bg.taxfiller.billing.model.InvalidSignatureException
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.PayloadTooLargeException
import bg.taxfiller.billing.model.PaymentEntry
import bg.taxfiller.billing.model.PaymentMethods
import bg.taxfiller.billing.model.PaymentProvider
import bg.taxfiller.billing.model.PaymentProviders
import bg.taxfiller.billing.model.PaymentSources
import bg.taxfiller.billing.model.PlanCheckoutNotices
import bg.taxfiller.billing.model.ProviderNotice
import bg.taxfiller.billing.model.SetupNotice
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.billing.model.WebhookCall
import bg.taxfiller.billing.repository.CheckoutStore
import bg.taxfiller.billing.repository.ProviderEvents
import bg.taxfiller.web.NotFoundException
import java.time.Duration
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeParseException

/** How much the webhook takes: the largest body and how far the provider's time may be from ours. */
data class WebhookSettings(
    val maxBytes: Int,
    val maxSkew: Duration,
)

/** What the webhook works with besides the record core: the providers, checkouts, events seen, the settlement and the flag. */
data class WebhookParts(
    val providers: PaymentProviders,
    val checkouts: CheckoutStore,
    val seen: ProviderEvents,
    val settlement: InvoiceSettlement,
    val flags: FeatureFlags,
    /** The notices about saved methods and their payments (AF40). */
    val saved: SavedMethodNotices,
)

/**
 * The payment provider's webhook. In this order, before anything of the body is read: its size (413), the provider
 * (404), the signature over the time and the exact bytes and the time itself (401 `invalid_signature`). Then the body is
 * read by the provider's adapter (400), the checkout it names is found with no firm bound (404, also when its firm has
 * `firm.billing` off), and in that firm's transaction: an event id seen before changes nothing; `payment.succeeded`
 * records the payment (`provider`, `card`, the provider's reference), marks the checkout paid and settles the invoice
 * while it still takes payments (else the payment is only kept, for the firm to refund). Notices that name a method's
 * setup or a charge with a saved method go to [SavedMethodNotices] (AF40); a checkout that is a person's plan's goes to
 * [PlanCheckoutNotices] (V31). Nothing of the body is logged.
 */
class PaymentWebhookService(
    core: RecordCore,
    private val parts: WebhookParts,
    private val settings: WebhookSettings,
    /** The checkouts of a person's plans (V31): a notice naming no firm checkout may name one of them. */
    private val plans: PlanCheckoutNotices = PlanCheckoutNotices.NONE,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val clock = core.clock

    fun receive(call: WebhookCall) {
        if (call.body.size > settings.maxBytes) throw PayloadTooLargeException()
        val provider = parts.providers.of(call.provider) ?: throw NotFoundException()
        verify(provider, call)
        when (val notice = provider.read(call.body)) {
            is CheckoutNotice -> checkout(provider, notice)
            is SetupNotice -> parts.saved.setup(provider, notice).forEach(provider::detach)
            is ChargeNotice -> parts.saved.charge(provider, notice)
        }
    }

    private fun checkout(
        provider: PaymentProvider,
        notice: CheckoutNotice,
    ) {
        val checkout = transactions.withoutFirm { parts.checkouts.forWebhook(notice.checkoutId) }
        if (checkout == null) {
            if (plans.take(provider, notice)) return
            throw NotFoundException()
        }
        if (checkout.provider != provider.name) throw NotFoundException()
        if (!parts.flags.enabled(FeatureFlags.BILLING, checkout.firmId.toString(), emptySet())) throw NotFoundException()
        transactions.inFirm(checkout.firmId) { take(provider, checkout, notice) }
    }

    private fun verify(
        provider: PaymentProvider,
        call: WebhookCall,
    ) {
        val timestamp = call.timestamp?.trim().orEmpty()
        val sent =
            try {
                OffsetDateTime.parse(timestamp).toInstant()
            } catch (_: DateTimeParseException) {
                throw InvalidSignatureException()
            }
        if (!provider.signatureValid(timestamp, call.body, call.signature)) throw InvalidSignatureException()
        if (Duration.between(sent, clock.instant()).abs() > settings.maxSkew) throw InvalidSignatureException()
    }

    private fun take(
        provider: PaymentProvider,
        found: Checkout,
        notice: CheckoutNotice,
    ) {
        val firmId = found.firmId
        if (!parts.seen.firstTime(firmId, provider.name, notice.eventId, clock.instant())) return
        if (notice.type != ProviderNotice.SUCCEEDED) return
        val checkout = parts.checkouts.findForUpdate(firmId, found.id) ?: throw NotFoundException()
        if (notice.currency != checkout.currency) throw ValidationFailedException(CURRENCY, "wrong_currency")
        val invoice =
            store.reader.findForUpdate(InvoiceKind.table, firmId, checkout.invoiceId)?.let(store.rows::toModel) ?: throw NotFoundException()
        val entry = PaymentEntry(notice.amount, notice.currency, LocalDate.ofInstant(notice.paidAt, SOFIA), PaymentMethods.CARD, null)
        parts.settlement.record(Caller.system(firmId), invoice, entry, PaymentOrigin(PaymentSources.PROVIDER, checkout.providerRef))
        parts.checkouts.markPaid(firmId, checkout.id)
    }

    private companion object {
        val SOFIA: ZoneId = ZoneId.of("Europe/Sofia")
        const val CURRENCY = "amount.currency"
    }
}
