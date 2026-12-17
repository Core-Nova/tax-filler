package bg.taxfiller.security.envelope

import java.security.GeneralSecurityException
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** A value or key could not be sealed or opened. The message never contains a value or a key. */
class EnvelopeException(
    message: String,
) : RuntimeException(message)

/**
 * AES-256-GCM with a random 12-byte IV per call: `iv | ciphertext | tag`. The associated data binds a sealed value to
 * where it belongs (a row, a column, an owner), so a copy moved elsewhere fails to open.
 */
class AesGcm(
    private val random: SecureRandom = SecureRandom(),
) {
    /** Seals [plaintext] under [key]; [associatedData] must be given again to open it. */
    fun seal(
        key: SecretKey,
        plaintext: ByteArray,
        associatedData: ByteArray,
    ): ByteArray {
        val iv = ByteArray(IV_BYTES).also { random.nextBytes(it) }
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))
        cipher.updateAAD(associatedData)
        return iv + cipher.doFinal(plaintext)
    }

    /** Opens what [seal] made; fails with [EnvelopeException] for another key, other associated data or a changed byte. */
    fun open(
        key: SecretKey,
        sealed: ByteArray,
        associatedData: ByteArray,
    ): ByteArray {
        if (sealed.size < IV_BYTES + TAG_BITS / Byte.SIZE_BITS) throw EnvelopeException("the sealed value is too short")
        return try {
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, sealed.copyOfRange(0, IV_BYTES)))
            cipher.updateAAD(associatedData)
            cipher.doFinal(sealed, IV_BYTES, sealed.size - IV_BYTES)
        } catch (_: GeneralSecurityException) {
            throw EnvelopeException("the sealed value could not be opened")
        }
    }

    private companion object {
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val IV_BYTES = 12
        const val TAG_BITS = 128
    }
}
