package bg.taxfiller.identity.model

import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

/** One-time link tokens: 32 random bytes, URL-safe; only the SHA-256 is ever stored or looked up. */
object OneTimeTokens {
    private val random = SecureRandom()

    fun generate(): String {
        val bytes = ByteArray(32)
        random.nextBytes(bytes)
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
    }

    fun hash(token: String): String =
        MessageDigest.getInstance("SHA-256").digest(token.toByteArray()).joinToString("") { "%02x".format(it) }
}
