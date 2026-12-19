package bg.taxfiller.identity.model

import java.security.MessageDigest
import java.security.SecureRandom
import java.time.Instant

/** Phone numbers of accounts (AF21): E.164 only, nothing is guessed or reformatted. */
object PhoneNumbers {
    /** `+`, then 7 to 15 digits, the first not 0; no spaces, dashes or brackets. */
    private val E164 = Regex("^\\+[1-9][0-9]{6,14}$")

    fun isE164(raw: String): Boolean = E164.matches(raw)
}

/** The one-time codes that verify a number: [LENGTH] random digits, compared in constant time. */
object PhoneCodes {
    const val LENGTH = 6
    private const val RADIX = 10
    private val random = SecureRandom()

    fun generate(): String = (1..LENGTH).joinToString("") { random.nextInt(RADIX).toString() }

    /** A code as the person typed it: exactly [LENGTH] digits, else not a code at all. */
    fun isWellFormed(code: String): Boolean = code.length == LENGTH && code.all { it in '0'..'9' }

    fun sameHash(
        expected: String,
        actual: String,
    ): Boolean = MessageDigest.isEqual(expected.toByteArray(), actual.toByteArray())
}

/** The account's number as its owner sees it; [codeExpiresAt] while a code for an unverified number still works. */
data class PhoneStatus(
    val number: String?,
    val verifiedAt: Instant?,
    val codeExpiresAt: Instant?,
) {
    /** Never prints the number. */
    override fun toString(): String = "PhoneStatus(number=${if (number == null) "none" else "set"}, verified=${verifiedAt != null})"
}

/** A code went out (or, past the per-number limit, silently did not): until when it works and when another may be asked for. */
data class PhoneCodeSent(
    val expiresAt: Instant,
    val resendAfter: Instant,
)
