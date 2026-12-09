package bg.taxfiller.conversation.crypto

import bg.taxfiller.conversation.model.InboundSignature
import java.security.MessageDigest
import java.util.HexFormat
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * The mail provider's webhook signature: hex HMAC-SHA256 under the shared [secret] of `X-Timestamp`, a dot and the
 * raw body, so neither the body nor the time can be changed or replayed later with a fresh time. Without a secret every
 * call is refused. Compared in constant time.
 */
class HmacInboundSignature(
    private val secret: String,
) : InboundSignature {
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
