package bg.taxfiller.identity.service

import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/** The key-encryption key (KEK) at work: seals the private half of a signing key for the database and opens it again. */
interface KeyWrapper {
    fun wrap(
        kid: String,
        plain: ByteArray,
    ): String

    /** Fails with [KeyWrapException] when the KEK is another one or the value changed or belongs to another key id. */
    fun unwrap(
        kid: String,
        wrapped: String,
    ): ByteArray
}

/** A stored key could not be opened. The message never contains key material. */
class KeyWrapException(
    message: String,
) : RuntimeException(message)

/** AES-256-GCM, random 96-bit nonce per value, the key id as associated data so a sealed key cannot be moved to another row. Output: base64(nonce | ciphertext | tag). */
class AesGcmKeyWrapper(
    kek: ByteArray,
) : KeyWrapper {
    private val key = SecretKeySpec(kek.also { require(it.size == KEK_BYTES) { "the KEK must be $KEK_BYTES bytes" } }, "AES")
    private val random = SecureRandom()

    override fun wrap(
        kid: String,
        plain: ByteArray,
    ): String {
        val nonce = ByteArray(NONCE_BYTES).also(random::nextBytes)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(TAG_BITS, nonce))
        cipher.updateAAD(kid.toByteArray())
        return Base64.getEncoder().encodeToString(nonce + cipher.doFinal(plain))
    }

    override fun unwrap(
        kid: String,
        wrapped: String,
    ): ByteArray =
        try {
            val raw = Base64.getDecoder().decode(wrapped)
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, raw.copyOfRange(0, NONCE_BYTES)))
            cipher.updateAAD(kid.toByteArray())
            cipher.doFinal(raw.copyOfRange(NONCE_BYTES, raw.size))
        } catch (_: java.security.GeneralSecurityException) {
            throw KeyWrapException("signing key $kid cannot be opened with the configured IDENTITY_SIGNING_KEK")
        } catch (_: IllegalArgumentException) {
            throw KeyWrapException("signing key $kid cannot be opened with the configured IDENTITY_SIGNING_KEK")
        }

    companion object {
        const val KEK_BYTES = 32
        private const val NONCE_BYTES = 12
        private const val TAG_BITS = 128
        private const val TRANSFORMATION = "AES/GCM/NoPadding"

        /** Reads the configured KEK: base64 of 32 bytes. The message never contains the value. */
        fun fromBase64(encoded: String): AesGcmKeyWrapper {
            val raw =
                try {
                    Base64.getDecoder().decode(encoded.trim())
                } catch (_: IllegalArgumentException) {
                    error("IDENTITY_SIGNING_KEK must be base64 of $KEK_BYTES bytes")
                }
            check(raw.size == KEK_BYTES) { "IDENTITY_SIGNING_KEK must be base64 of $KEK_BYTES bytes" }
            return AesGcmKeyWrapper(raw)
        }
    }
}
