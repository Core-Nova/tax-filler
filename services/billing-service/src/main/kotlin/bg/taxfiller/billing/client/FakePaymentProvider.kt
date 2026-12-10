package bg.taxfiller.billing.client

import bg.taxfiller.billing.model.CheckoutRequest
import bg.taxfiller.billing.model.CheckoutStart
import bg.taxfiller.billing.model.PaymentProvider
import bg.taxfiller.billing.model.ProviderNotice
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
 * under [checkoutBaseUrl] named by the checkout id; the provider's notices are signed with [signature] and shaped
 * `{eventId, type, checkoutId, amount: {amount, currency}, paidAt}`. A real provider is another [PaymentProvider].
 */
class FakePaymentProvider(
    private val checkoutBaseUrl: String,
    private val signature: HmacWebhookSignature,
    private val json: ObjectMapper,
) : PaymentProvider {
    override val name = NAME

    override fun startCheckout(request: CheckoutRequest): CheckoutStart =
        CheckoutStart("fake_${request.checkoutId}", "${checkoutBaseUrl.trimEnd('/')}/${request.checkoutId}")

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
        val checkoutId = text(node, CHECKOUT_ID)?.let { runCatching { UUID.fromString(it) }.getOrNull() }
        val amount = text(node.path(AMOUNT), AMOUNT)?.let { runCatching { BigDecimal(it) }.getOrNull() }?.takeIf { it.signum() > 0 }
        val currency = text(node.path(AMOUNT), CURRENCY)?.takeIf { it in CURRENCIES }
        val paidAt = text(node, PAID_AT)?.let { runCatching { Instant.parse(it) }.getOrNull() }
        if (checkoutId == null) throw ValidationFailedException(CHECKOUT_ID, "invalid")
        if (amount == null || amount.scale() > CENTS) throw ValidationFailedException("$AMOUNT.$AMOUNT", "invalid")
        if (currency == null) throw ValidationFailedException("$AMOUNT.$CURRENCY", "invalid")
        if (paidAt == null) throw ValidationFailedException(PAID_AT, "invalid")
        return ProviderNotice(eventId, type, checkoutId, amount, currency, paidAt)
    }

    private fun text(
        node: JsonNode,
        field: String,
    ): String? =
        node
            .path(field)
            .takeIf { it.isTextual }
            ?.asText()
            ?.trim()
            ?.takeIf { it.isNotEmpty() }

    companion object {
        const val NAME = "fake"
        private const val BODY = "body"
        private const val EVENT_ID = "eventId"
        private const val TYPE = "type"
        private const val CHECKOUT_ID = "checkoutId"
        private const val AMOUNT = "amount"
        private const val CURRENCY = "currency"
        private const val PAID_AT = "paidAt"
        private const val MAX_ID = 100
        private const val CENTS = 2
        private val CURRENCIES = setOf("BGN", "EUR")
    }
}
