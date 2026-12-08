package bg.taxfiller.practice.client

import bg.taxfiller.practice.model.SignatureTicket
import bg.taxfiller.practice.model.SigningRequest
import java.security.MessageDigest
import java.util.HexFormat
import java.util.UUID
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * The simple e-signature: the client signs in the portal (the BFF's `proposals/{id}/sign`) and the result comes back
 * as a callback signed with HMAC-SHA256 under the shared [callbackSecret] (hex, optionally `sha256=` in front). No
 * external call is made; a qualified provider (Evrotrust, B-Trust) is another implementation of [SignatureProvider].
 * Without a secret every callback is refused.
 */
class SimpleSignatureProvider(
    private val callbackSecret: String,
) : SignatureProvider {
    override fun requestSignature(request: SigningRequest): SignatureTicket = SignatureTicket(NAME, "$NAME-${UUID.randomUUID()}")

    override fun verifyCallback(
        body: ByteArray,
        signature: String?,
    ): Boolean {
        if (callbackSecret.isBlank() || signature.isNullOrBlank()) return false
        val sent = runCatching { HexFormat.of().parseHex(signature.trim().removePrefix(PREFIX)) }.getOrNull() ?: return false
        return MessageDigest.isEqual(sign(callbackSecret, body), sent)
    }

    companion object {
        const val NAME = "simple"
        private const val PREFIX = "sha256="
        private const val ALGORITHM = "HmacSHA256"

        /** The HMAC-SHA256 of [body] under [secret]: what the provider puts in `X-Signature` (as hex). */
        fun sign(
            secret: String,
            body: ByteArray,
        ): ByteArray {
            val mac = Mac.getInstance(ALGORITHM)
            mac.init(SecretKeySpec(secret.toByteArray(), ALGORITHM))
            return mac.doFinal(body)
        }
    }
}
