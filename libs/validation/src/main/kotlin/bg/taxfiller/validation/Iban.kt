package bg.taxfiller.validation

import java.math.BigInteger

/**
 * The international bank account number of ISO 13616, for any country: shape and the mod-97 checksum. Country rules
 * (which countries' accounts a return accepts, a country's own account layout) belong to the country adapters
 * (`jurisdictions/<cc>`), never here.
 */
object Iban {
    private val SHAPE = Regex("^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$")
    private val NINETY_SEVEN = BigInteger.valueOf(97)
    private const val CHECK_BASE = 98

    /** Accepts spaces and lower case; validates the shape and the ISO 13616 mod-97 checksum. */
    fun isValid(value: String): Boolean {
        val v = normalise(value)
        return SHAPE.matches(v) && mod97(v) == 1
    }

    /** Without spaces, in upper case: the form to store. */
    fun normalise(value: String): String = value.replace(" ", "").uppercase()

    /** The two check digits of the account [bban] of [country] (ISO 3166-1 alpha-2), so `country + digits + bban` is valid. */
    fun checkDigits(
        country: String,
        bban: String,
    ): String = "%02d".format(CHECK_BASE - mod97("${country}00$bban"))

    /** The remainder of the rearranged number divided by 97; 1 for a valid IBAN. */
    fun mod97(v: String): Int {
        val rearranged = v.substring(4) + v.substring(0, 4)
        val digits = StringBuilder()
        for (c in rearranged) {
            if (c in '0'..'9') digits.append(c) else digits.append(c - 'A' + 10)
        }
        return BigInteger(digits.toString()).mod(NINETY_SEVEN).toInt()
    }
}
