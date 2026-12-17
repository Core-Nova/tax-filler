package bg.taxfiller.jurisdictions.bg

import java.time.DateTimeException
import java.time.LocalDate

/**
 * Checksum rules of the Bulgarian identifiers (moved from libs/validation in CY11; services reach them only through
 * [BgIdentifier], the adapter's [IdentifierValidator][bg.taxfiller.jurisdiction.IdentifierValidator]s).
 * Source: skills/tax-law/bg/identifiers-and-validation.
 */
object Egn {
    private val WEIGHTS = intArrayOf(2, 4, 8, 5, 10, 9, 7, 3, 6)

    fun isValid(value: String): Boolean = birthDate(value) != null && checkDigit(value) == value[9].digitToInt()

    /** Birth date encoded in the first six digits, or null when the value is not ten digits or the date is impossible. */
    fun birthDate(value: String): LocalDate? {
        if (value.length != 10 || !value.all { it in '0'..'9' }) return null
        val yy = value.substring(0, 2).toInt()
        val mm = value.substring(2, 4).toInt()
        val dd = value.substring(4, 6).toInt()
        val (year, month) =
            when (mm) {
                in 1..12 -> 1900 + yy to mm
                in 21..32 -> 1800 + yy to mm - 20
                in 41..52 -> 2000 + yy to mm - 40
                else -> return null
            }
        return try {
            LocalDate.of(year, month, dd)
        } catch (_: DateTimeException) {
            null
        }
    }

    /** True for male, false for female; the ninth digit is even for male. */
    fun isMale(value: String): Boolean = value[8].digitToInt() % 2 == 0

    /** The check digit of the first nine digits (the synthetic test identities use it too). */
    fun checkDigit(firstNine: String): Int {
        val sum = (0 until 9).sumOf { firstNine[it].digitToInt() * WEIGHTS[it] }
        val rem = sum % 11
        return if (rem == 10) 0 else rem
    }
}

/** Personal number of a foreigner (ЛНЧ). */
object Lnch {
    private val WEIGHTS = intArrayOf(21, 19, 17, 13, 11, 9, 7, 3, 1)

    fun isValid(value: String): Boolean {
        if (value.length != 10 || !value.all { it in '0'..'9' }) return false
        return checkDigit(value) == value[9].digitToInt()
    }

    /** The check digit of the first nine digits. */
    fun checkDigit(firstNine: String): Int = (0 until 9).sumOf { firstNine[it].digitToInt() * WEIGHTS[it] } % 10
}

/** Company number (ЕИК / БУЛСТАТ), nine digits, or thirteen for a branch. */
object Eik {
    fun isValid(value: String): Boolean {
        if (!value.all { it in '0'..'9' }) return false
        return when (value.length) {
            9 -> check9(value) == value[8].digitToInt()
            13 -> check9(value) == value[8].digitToInt() && check13(value) == value[12].digitToInt()
            else -> false
        }
    }

    /** The ninth digit of a company number from its first eight. */
    fun check9(v: String): Int {
        var rem = (0 until 8).sumOf { v[it].digitToInt() * (it + 1) } % 11
        if (rem == 10) rem = (0 until 8).sumOf { v[it].digitToInt() * (it + 3) } % 11
        return if (rem == 10) 0 else rem
    }

    internal fun check13(v: String): Int {
        val first = intArrayOf(2, 7, 3, 5)
        val second = intArrayOf(4, 9, 5, 7)
        var rem = (0 until 4).sumOf { v[8 + it].digitToInt() * first[it] } % 11
        if (rem == 10) rem = (0 until 4).sumOf { v[8 + it].digitToInt() * second[it] } % 11
        return if (rem == 10) 0 else rem
    }
}
