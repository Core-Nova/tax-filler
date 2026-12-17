package bg.taxfiller.jurisdictions.bg.print

import java.time.DateTimeException
import java.time.LocalDate

/**
 * Tells an ЕГН from an ЛНЧ by checksum, only to print the code of the number on the form (1 or 3). It does not
 * validate input: filing-service did that when the number was saved.
 */
internal object PersonalNumbers {
    private val EGN_WEIGHTS = intArrayOf(2, 4, 8, 5, 10, 9, 7, 3, 6)
    private val LNCH_WEIGHTS = intArrayOf(21, 19, 17, 13, 11, 9, 7, 3, 1)
    private const val LENGTH = 10
    private const val EGN_MODULUS = 11
    private const val LNCH_MODULUS = 10
    private const val TEN = 10
    private const val MONTH_OFFSET_1800 = 20
    private const val MONTH_OFFSET_2000 = 40
    private const val CENTURY_1800 = 1800
    private const val CENTURY_1900 = 1900
    private const val CENTURY_2000 = 2000
    private const val MONTHS = 12

    fun isEgn(number: String): Boolean = isDigits(number) && checksum(number, EGN_WEIGHTS, EGN_MODULUS) && realDate(number)

    fun isLnch(number: String): Boolean = isDigits(number) && checksum(number, LNCH_WEIGHTS, LNCH_MODULUS)

    private fun isDigits(number: String): Boolean = number.length == LENGTH && number.all { it in '0'..'9' }

    private fun checksum(
        number: String,
        weights: IntArray,
        modulus: Int,
    ): Boolean {
        val sum = weights.indices.sumOf { (number[it] - '0') * weights[it] }
        return sum % modulus % TEN == number[LENGTH - 1] - '0'
    }

    /** The first six digits are `yymmdd`, the month shifted by 20 (born 18xx) or 40 (born 20xx). */
    private fun realDate(number: String): Boolean {
        val yy = number.substring(0, 2).toInt()
        val mm = number.substring(2, 4).toInt()
        val dd = number.substring(4, 6).toInt()
        val (century, month) =
            when {
                mm > MONTH_OFFSET_2000 -> CENTURY_2000 to mm - MONTH_OFFSET_2000
                mm > MONTH_OFFSET_1800 -> CENTURY_1800 to mm - MONTH_OFFSET_1800
                else -> CENTURY_1900 to mm
            }
        if (month !in 1..MONTHS) return false
        return try {
            LocalDate.of(century + yy, month, dd)
            true
        } catch (_: DateTimeException) {
            false
        }
    }
}
