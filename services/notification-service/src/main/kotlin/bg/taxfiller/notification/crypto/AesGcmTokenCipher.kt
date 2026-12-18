package bg.taxfiller.notification.crypto

import bg.taxfiller.notification.model.SealedToken
import bg.taxfiller.notification.model.TokenCipher
import bg.taxfiller.notification.model.TokenKeyUnavailableException
import java.security.GeneralSecurityException
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import java.util.HexFormat
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/** A sealed token that cannot be opened (unknown key, damaged or moved). Its message never holds the token. */
class TokenCipherException(
    message: String,
) : IllegalStateException(message)

/**
 * The keys that seal device tokens: `NOTIFICATION_TOKEN_KEYS` = `kid1:base64key,kid2:base64key` (32 bytes each),
 * [activeKeyId] seals new tokens, every listed key opens. Empty: the public development key, which [TokenKeys.choose]
 * allows only behind a plain-http issuer.
 */
class TokenKeys(
    private val byId: Map<String, SecretKey>,
    val activeKeyId: String,
) {
    fun key(keyId: String): SecretKey? = byId[keyId]

    /** Every key id that opens, the active one first. */
    val keyIds: List<String> get() = listOf(activeKeyId) + (byId.keys - activeKeyId)

    companion object {
        const val DEV_KEY_ID = "dev-insecure-key"
        private const val KEY_BYTES = 32
        private val KEY_ID = Regex("^[A-Za-z0-9_.-]{1,32}$")

        /** Null when no key may be used (none configured behind https): device tokens are then refused. */
        fun choose(
            keys: String,
            active: String,
            issuer: String,
        ): TokenKeys? {
            val parsed = parse(keys)
            if (parsed.isEmpty()) return if (issuer.startsWith("https://")) null else development()
            val activeId = active.trim().ifEmpty { parsed.keys.first() }
            check(activeId in parsed) { "NOTIFICATION_TOKEN_KEY_ACTIVE names a key that is not in NOTIFICATION_TOKEN_KEYS" }
            return TokenKeys(parsed, activeId)
        }

        private fun development(): TokenKeys {
            val raw = MessageDigest.getInstance("SHA-256").digest("notification-service development token key, public".toByteArray())
            return TokenKeys(mapOf(DEV_KEY_ID to SecretKeySpec(raw, "AES")), DEV_KEY_ID)
        }

        private fun parse(keys: String): Map<String, SecretKey> =
            keys
                .split(',')
                .map { it.trim() }
                .filter { it.isNotEmpty() }
                .associate { entry ->
                    val id = entry.substringBefore(':')
                    check(KEY_ID.matches(id)) { "NOTIFICATION_TOKEN_KEYS has a key id that is not valid" }
                    val raw = runCatching { Base64.getDecoder().decode(entry.substringAfter(':', "")) }.getOrNull()
                    check(raw != null && raw.size == KEY_BYTES) { "NOTIFICATION_TOKEN_KEYS keys must be base64 of $KEY_BYTES bytes" }
                    id to SecretKeySpec(raw, "AES")
                }
    }
}

/** AES-256-GCM with a random 12-byte IV per token; the device id is the associated data. */
class AesGcmTokenCipher(
    private val keys: TokenKeys,
    private val random: SecureRandom = SecureRandom(),
) : TokenCipher {
    override val activeKeyId: String get() = keys.activeKeyId

    override fun seal(
        token: String,
        binding: String,
    ): SealedToken {
        val key = keys.key(keys.activeKeyId) ?: throw TokenCipherException("the active key is not available")
        val iv = ByteArray(IV_BYTES).also { random.nextBytes(it) }
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))
        cipher.updateAAD(binding.toByteArray(Charsets.UTF_8))
        val sealed = cipher.doFinal(token.toByteArray(Charsets.UTF_8))
        return SealedToken(keys.activeKeyId, Base64.getEncoder().encodeToString(iv + sealed))
    }

    override fun open(
        sealed: SealedToken,
        binding: String,
    ): String {
        val key = keys.key(sealed.keyId) ?: throw TokenCipherException("unknown key id")
        val raw = runCatching { Base64.getDecoder().decode(sealed.payload) }.getOrNull()
        if (raw == null || raw.size < IV_BYTES + TAG_BITS / Byte.SIZE_BITS) throw TokenCipherException("the stored token is not readable")
        return try {
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, raw.copyOfRange(0, IV_BYTES)))
            cipher.updateAAD(binding.toByteArray(Charsets.UTF_8))
            String(cipher.doFinal(raw, IV_BYTES, raw.size - IV_BYTES), Charsets.UTF_8)
        } catch (_: GeneralSecurityException) {
            throw TokenCipherException("the stored token could not be opened")
        }
    }

    override fun index(token: String): String = indexWith(keys.activeKeyId, token)

    override fun indexes(token: String): List<String> = keys.keyIds.map { indexWith(it, token) }

    private fun indexWith(
        keyId: String,
        token: String,
    ): String {
        val key = keys.key(keyId) ?: throw TokenCipherException("the key is not available")
        val mac = Mac.getInstance(HMAC)
        mac.init(SecretKeySpec(key.encoded, HMAC))
        mac.update(INDEX_DOMAIN)
        return HexFormat.of().formatHex(mac.doFinal(token.toByteArray(Charsets.UTF_8)))
    }

    private companion object {
        const val HMAC = "HmacSHA256"
        val INDEX_DOMAIN = "notification-device-token|".toByteArray(Charsets.UTF_8)
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val IV_BYTES = 12
        const val TAG_BITS = 128
    }
}

/** Behind an https issuer without configured keys: every use is refused, so no token is kept unprotected. */
class UnavailableTokenCipher : TokenCipher {
    override val activeKeyId: String = ""

    override fun seal(
        token: String,
        binding: String,
    ): SealedToken = throw TokenKeyUnavailableException()

    override fun open(
        sealed: SealedToken,
        binding: String,
    ): String = throw TokenKeyUnavailableException()

    override fun index(token: String): String = throw TokenKeyUnavailableException()

    override fun indexes(token: String): List<String> = throw TokenKeyUnavailableException()
}
