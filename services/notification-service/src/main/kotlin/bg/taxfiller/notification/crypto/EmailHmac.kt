package bg.taxfiller.notification.crypto

import bg.taxfiller.notification.model.AddressHasher
import bg.taxfiller.notification.model.EmailCategory
import bg.taxfiller.notification.model.EmailEventSignature
import bg.taxfiller.notification.model.UnsubscribeClaim
import bg.taxfiller.notification.model.UnsubscribeTokens
import java.security.MessageDigest
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.Base64
import java.util.HexFormat
import java.util.Locale
import java.util.UUID
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

private const val ALGORITHM = "HmacSHA256"

private fun hmac(
    secret: String,
    vararg parts: ByteArray,
): ByteArray {
    val mac = Mac.getInstance(ALGORITHM)
    mac.init(SecretKeySpec(secret.toByteArray(Charsets.UTF_8), ALGORITHM))
    parts.forEach { mac.update(it) }
    return mac.doFinal()
}

/**
 * The mail provider's webhook signature, as in conversation-service: hex HMAC-SHA256 under the shared [secret] of
 * `X-Timestamp`, a dot and the exact body bytes, so neither the body nor the time can be swapped. Without a secret
 * every call is refused. Compared in constant time.
 */
class HmacEmailEventSignature(
    private val secret: String,
) : EmailEventSignature {
    override fun valid(
        timestamp: String,
        body: ByteArray,
        signature: String?,
    ): Boolean {
        if (secret.isBlank() || signature.isNullOrBlank()) return false
        val sent = runCatching { HexFormat.of().parseHex(signature.trim()) }.getOrNull() ?: return false
        return MessageDigest.isEqual(sign(secret, timestamp, body), sent)
    }

    companion object {
        /** What the provider puts in `X-Signature` (as hex) for [body] sent at [timestamp]. */
        fun sign(
            secret: String,
            timestamp: String,
            body: ByteArray,
        ): ByteArray = hmac(secret, timestamp.toByteArray(Charsets.UTF_8), byteArrayOf('.'.code.toByte()), body)
    }
}

/** HMAC-SHA256 of the address in lower case under [key]: the same address always gives the same hash, and no hash gives an address back. */
class HmacAddressHasher(
    private val key: String,
) : AddressHasher {
    override val available: Boolean = key.isNotBlank()

    override fun hash(address: String): String {
        check(available) { "no address hash key is configured" }
        val normalised = address.trim().lowercase(Locale.ROOT)
        return HexFormat.of().formatHex(hmac(key, DOMAIN, normalised.toByteArray(Charsets.UTF_8)))
    }

    private companion object {
        val DOMAIN = "email-address:".toByteArray(Charsets.UTF_8)
    }
}

/**
 * `<payload>.<mac>`, both base64url: the payload is account id, category and expiry (`|` separated), the mac an
 * HMAC-SHA256 of it under [secret]. Nothing in it is secret, only unforgeable; it can only switch one category off.
 */
class HmacUnsubscribeTokens(
    private val secret: String,
    private val clock: Clock,
    private val lifetime: Duration,
) : UnsubscribeTokens {
    override val available: Boolean = secret.isNotBlank()

    override fun issue(
        accountId: UUID,
        category: EmailCategory,
    ): String {
        check(available) { "no unsubscribe secret is configured" }
        val expires = clock.instant().plus(lifetime).epochSecond
        val payload = ENCODER.encodeToString("$accountId|${category.code}|$expires".toByteArray(Charsets.UTF_8))
        return "$payload.${ENCODER.encodeToString(mac(payload))}"
    }

    override fun verify(token: String): UnsubscribeClaim? {
        if (!available) return null
        val parts = token.split('.')
        if (parts.size != PARTS) return null
        val sent = runCatching { DECODER.decode(parts[1]) }.getOrNull() ?: return null
        if (!MessageDigest.isEqual(mac(parts[0]), sent)) return null
        val fields = runCatching { String(DECODER.decode(parts[0]), Charsets.UTF_8).split('|') }.getOrNull() ?: return null
        return claimOf(fields)?.takeIf { it.expiresAt.isAfter(clock.instant()) }
    }

    private fun claimOf(fields: List<String>): UnsubscribeClaim? {
        if (fields.size != FIELDS) return null
        val account = runCatching { UUID.fromString(fields[0]) }.getOrNull() ?: return null
        val category = EmailCategory.fromCode(fields[1]) ?: return null
        val expires = fields[2].toLongOrNull() ?: return null
        return UnsubscribeClaim(account, category, Instant.ofEpochSecond(expires))
    }

    private fun mac(payload: String): ByteArray = hmac(secret, DOMAIN, payload.toByteArray(Charsets.UTF_8))

    private companion object {
        const val PARTS = 2
        const val FIELDS = 3
        val ENCODER: Base64.Encoder = Base64.getUrlEncoder().withoutPadding()
        val DECODER: Base64.Decoder = Base64.getUrlDecoder()
        val DOMAIN = "unsubscribe:".toByteArray(Charsets.UTF_8)
    }
}
