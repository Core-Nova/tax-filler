package bg.taxfiller.billing.client

import bg.taxfiller.billing.model.ChargeRequest
import bg.taxfiller.billing.model.ChargeResult
import bg.taxfiller.billing.model.CheckoutNotice
import bg.taxfiller.billing.model.CheckoutRequest
import bg.taxfiller.billing.model.CheckoutStart
import bg.taxfiller.billing.model.PaymentProvider
import bg.taxfiller.billing.model.ProviderNotice
import bg.taxfiller.billing.model.ProviderRefundRequest
import bg.taxfiller.billing.model.ProviderRefundResult
import bg.taxfiller.billing.model.SetupRequest
import bg.taxfiller.billing.model.SetupStart
import bg.taxfiller.billing.model.ValidationFailedException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.math.BigDecimal
import java.security.MessageDigest
import java.time.Instant
import java.util.HexFormat
import java.util.UUID
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * A payment provider's webhook signature: hex HMAC-SHA256 under the shared [secret] of `X-Timestamp`, a dot and the raw
 * body (as conversation-service's inbound mail), so neither the body nor the time can be changed or replayed later with
 * a fresh time. Without a secret every call is refused. Compared in constant time.
 */
class HmacWebhookSignature(
    private val secret: String,
) {
    fun valid(
        timestamp: String,
        body: ByteArray,
        signature: String?,
    ): Boolean {
        if (secret.isBlank() || signature.isNullOrBlank()) return false
        val sent = runCatching { HexFormat.of().parseHex(signature.trim()) }.getOrNull() ?: return false
        return MessageDigest.isEqual(sign(secret, timestamp, body), sent)
    }

    /** The hex `X-Signature` this key gives [body] sent at [timestamp] (the sandbox signs its own notices, OP14). */
    fun signHex(
        timestamp: String,
        body: ByteArray,
    ): String = HexFormat.of().formatHex(sign(secret, timestamp, body))

    companion object {
        private const val ALGORITHM = "HmacSHA256"

        /** What the provider puts in `X-Signature` (as hex) for [body] sent at [timestamp]. */
        fun sign(
            secret: String,
            timestamp: String,
            body: ByteArray,
        ): ByteArray {
            val mac = Mac.getInstance(ALGORITHM)
            mac.init(SecretKeySpec(secret.toByteArray(), ALGORITHM))
            mac.update(timestamp.toByteArray(Charsets.UTF_8))
            mac.update('.'.code.toByte())
            return mac.doFinal(body)
        }
    }
}

/**
 * The development and test payment provider (`fake`): no money moves and no card data exists. A checkout is a page
 * under [pages]`.checkout` named by the checkout id, a method's setup a page under [pages]`.setup` named by the method
 * id; a charge returns a reference at once and its outcome comes as a notice. Notices are signed with [signature] and
 * shaped by what they name: `{eventId, type, checkoutId, amount: {amount, currency}, paidAt}` (a checkout),
 * `{eventId, type, setupId, method: {token, last4, brand?, expMonth?, expYear?, mandateReference?}}` (a setup) or
 * `{eventId, type, chargeId, at, failureCode?}` (a charge). A real provider is another [PaymentProvider].
 */
class FakePaymentProvider(
    private val pages: FakePages,
    private val signature: HmacWebhookSignature,
    private val json: ObjectMapper,
) : PaymentProvider {
    override val name = NAME

    override fun startCheckout(request: CheckoutRequest): CheckoutStart =
        CheckoutStart("fake_${request.checkoutId}", "${pages.checkout.trimEnd('/')}/${request.checkoutId}")

    override fun startSetup(request: SetupRequest): SetupStart =
        SetupStart("fake_setup_${request.methodId}", "${pages.setup.trimEnd('/')}/${request.methodId}")

    override fun charge(request: ChargeRequest): ChargeResult = ChargeResult.pending("fake_charge_${request.attemptId}")

    override fun detach(providerToken: String) = Unit

    /** Every refund is taken at once (no money moves): `fake_refund_<idempotency key>`. */
    override fun refund(request: ProviderRefundRequest): ProviderRefundResult =
        ProviderRefundResult("fake_refund_${request.idempotencyKey}", ProviderRefundResult.SUCCEEDED)

    override fun signatureValid(
        timestamp: String,
        body: ByteArray,
        signature: String?,
    ): Boolean = this.signature.valid(timestamp, body, signature)

    override fun read(body: ByteArray): ProviderNotice {
        val node =
            runCatching { json.readTree(body) }.getOrNull()?.takeIf { it.isObject } ?: throw ValidationFailedException(BODY, "invalid")
        val eventId = text(node, EVENT_ID)?.takeIf { it.length <= MAX_ID } ?: throw ValidationFailedException(EVENT_ID, "required")
        val type = text(node, TYPE)?.takeIf { it.length <= MAX_ID } ?: throw ValidationFailedException(TYPE, "required")
        return when {
            node.has(SETUP_ID) -> FakeNotices.setup(node, eventId, type)
            node.has(CHARGE_ID) -> FakeNotices.charge(node, eventId, type)
            else -> checkout(node, eventId, type)
        }
    }

    private fun checkout(
        node: JsonNode,
        eventId: String,
        type: String,
    ): CheckoutNotice {
        val checkoutId = text(node, CHECKOUT_ID)?.let { runCatching { UUID.fromString(it) }.getOrNull() }
        val amount = text(node.path(AMOUNT), AMOUNT)?.let { runCatching { BigDecimal(it) }.getOrNull() }?.takeIf { it.signum() > 0 }
        val currency = text(node.path(AMOUNT), CURRENCY)?.takeIf { it in CURRENCIES }
        val paidAt = text(node, PAID_AT)?.let { runCatching { Instant.parse(it) }.getOrNull() }
        if (checkoutId == null) throw ValidationFailedException(CHECKOUT_ID, "invalid")
        if (amount == null || amount.scale() > CENTS) throw ValidationFailedException("$AMOUNT.$AMOUNT", "invalid")
        if (currency == null) throw ValidationFailedException("$AMOUNT.$CURRENCY", "invalid")
        if (paidAt == null) throw ValidationFailedException(PAID_AT, "invalid")
        return CheckoutNotice(eventId, type, checkoutId, amount, currency, paidAt)
    }

    companion object {
        const val NAME = "fake"
        private const val BODY = "body"
        private const val EVENT_ID = "eventId"
        private const val TYPE = "type"
        private const val CHECKOUT_ID = "checkoutId"
        private const val SETUP_ID = "setupId"
        private const val CHARGE_ID = "chargeId"
        private const val AMOUNT = "amount"
        private const val CURRENCY = "currency"
        private const val PAID_AT = "paidAt"
        private const val MAX_ID = 100
        private const val CENTS = 2
        private val CURRENCIES = setOf("BGN", "EUR")

        /** A trimmed non-empty text field of [node], else null. */
        internal fun text(
            node: JsonNode,
            field: String,
        ): String? =
            node
                .path(field)
                .takeIf { it.isTextual }
                ?.asText()
                ?.trim()
                ?.takeIf { it.isNotEmpty() }
    }
}

/** Where the fake provider's hosted pages live (development only): checkouts and method setups. */
data class FakePages(
    val checkout: String,
    val setup: String,
)
