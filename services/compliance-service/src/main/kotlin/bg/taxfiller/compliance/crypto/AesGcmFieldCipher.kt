package bg.taxfiller.compliance.crypto

import bg.taxfiller.compliance.model.FieldCipher
import bg.taxfiller.compliance.model.SealedValue
import java.security.GeneralSecurityException
import java.security.SecureRandom
import java.util.Base64
import java.util.HexFormat
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/** A sealed value that cannot be opened (unknown key, damaged or moved). Its message never holds the value. */
class FieldCipherException(
    message: String,
) : IllegalStateException(message)

/**
 * AES-256-GCM with a random 12-byte IV per value, as filing-service and conversation-service seal theirs. The associated data is the
 * binding the caller names (firm, record type and id), so a ciphertext copied to another record fails to open.
 */
class AesGcmFieldCipher(
    private val keys: KeyProvider,
    private val random: SecureRandom = SecureRandom(),
) : FieldCipher {
    override val activeKeyId: String get() = keys.activeKeyId

    override fun seal(
        plaintext: String,
        binding: String,
    ): SealedValue {
        val keyId = keys.activeKeyId
        val key = keys.key(keyId) ?: throw FieldCipherException("the active key is not available")
        val iv = ByteArray(IV_BYTES).also { random.nextBytes(it) }
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))
        cipher.updateAAD(binding.toByteArray(Charsets.UTF_8))
        val sealed = cipher.doFinal(plaintext.toByteArray(Charsets.UTF_8))
        return SealedValue(keyId, Base64.getEncoder().encodeToString(iv + sealed))
    }

    override fun open(
        value: SealedValue,
        binding: String,
    ): String {
        val key = keys.key(value.keyId) ?: throw FieldCipherException("unknown key id")
        val raw =
            try {
                Base64.getDecoder().decode(value.payload)
            } catch (_: IllegalArgumentException) {
                throw FieldCipherException("the stored value is not readable")
            }
        if (raw.size < IV_BYTES + TAG_BITS / Byte.SIZE_BITS) throw FieldCipherException("the stored value is not readable")
        return try {
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, raw.copyOfRange(0, IV_BYTES)))
            cipher.updateAAD(binding.toByteArray(Charsets.UTF_8))
            String(cipher.doFinal(raw, IV_BYTES, raw.size - IV_BYTES), Charsets.UTF_8)
        } catch (_: GeneralSecurityException) {
            throw FieldCipherException("the stored value could not be opened")
        }
    }

    override fun index(value: String): String = indexWith(keys.activeKeyId, value)

    override fun indexes(value: String): List<String> = keys.keyIds.map { indexWith(it, value) }

    private fun indexWith(
        keyId: String,
        value: String,
    ): String {
        val key = keys.key(keyId) ?: throw FieldCipherException("the key is not available")
        val mac = Mac.getInstance(HMAC)
        mac.init(SecretKeySpec(key.encoded, HMAC))
        mac.update(INDEX_DOMAIN)
        return HexFormat.of().formatHex(mac.doFinal(value.toByteArray(Charsets.UTF_8)))
    }

    private companion object {
        const val HMAC = "HmacSHA256"
        val INDEX_DOMAIN = "compliance-index|".toByteArray(Charsets.UTF_8)
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val IV_BYTES = 12
        const val TAG_BITS = 128
    }
}
