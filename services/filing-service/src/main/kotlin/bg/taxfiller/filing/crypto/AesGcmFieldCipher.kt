package bg.taxfiller.filing.crypto

import java.security.GeneralSecurityException
import java.security.SecureRandom
import java.util.Base64
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec

/**
 * AES-256-GCM with a random 12-byte IV per value. The associated data is the case id and the column name,
 * so a ciphertext copied to another row or column fails to open. Never logs or reports a value.
 */
class AesGcmFieldCipher(
    private val keys: KeyProvider,
    private val random: SecureRandom = SecureRandom(),
) : FieldCipher {
    override fun encrypt(
        plaintext: String,
        caseId: UUID,
        column: String,
    ): EncryptedValue {
        val keyId = keys.activeKeyId
        val key = keys.key(keyId) ?: throw FieldCipherException("the active key is not available")
        val iv = ByteArray(IV_BYTES).also { random.nextBytes(it) }
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))
        cipher.updateAAD(associatedData(caseId, column))
        val sealed = cipher.doFinal(plaintext.toByteArray(Charsets.UTF_8))
        return EncryptedValue(keyId, Base64.getEncoder().encodeToString(iv + sealed))
    }

    override fun decrypt(
        value: EncryptedValue,
        caseId: UUID,
        column: String,
    ): String {
        val key = keys.key(value.keyId) ?: throw FieldCipherException("unknown key id ${value.keyId}")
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
            cipher.updateAAD(associatedData(caseId, column))
            String(cipher.doFinal(raw, IV_BYTES, raw.size - IV_BYTES), Charsets.UTF_8)
        } catch (_: GeneralSecurityException) {
            throw FieldCipherException("the stored value could not be opened")
        }
    }

    private fun associatedData(
        caseId: UUID,
        column: String,
    ): ByteArray = "$caseId|$column".toByteArray(Charsets.UTF_8)

    private companion object {
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val IV_BYTES = 12
        const val TAG_BITS = 128
    }
}
