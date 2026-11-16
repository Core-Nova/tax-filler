package bg.taxfiller.identity.service

import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/** Protects values that must be read back, such as TOTP secrets, while they sit in the database. */
interface SecretCipher {
    fun encrypt(plain: String): String

    fun decrypt(cipherText: String): String
}

/** AES-256-GCM with a random nonce per value; the key is derived from the configured passphrase. */
class AesGcmSecretCipher(
    passphrase: String,
) : SecretCipher {
    private val key = SecretKeySpec(MessageDigest.getInstance("SHA-256").digest(passphrase.toByteArray()), "AES")
    private val random = SecureRandom()

    override fun encrypt(plain: String): String {
        val nonce = ByteArray(NONCE_BYTES).also(random::nextBytes)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(TAG_BITS, nonce))
        return Base64.getEncoder().encodeToString(nonce + cipher.doFinal(plain.toByteArray()))
    }

    override fun decrypt(cipherText: String): String {
        val raw = Base64.getDecoder().decode(cipherText)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, raw.copyOfRange(0, NONCE_BYTES)))
        return String(cipher.doFinal(raw.copyOfRange(NONCE_BYTES, raw.size)))
    }

    private companion object {
        const val NONCE_BYTES = 12
        const val TAG_BITS = 128
    }
}
