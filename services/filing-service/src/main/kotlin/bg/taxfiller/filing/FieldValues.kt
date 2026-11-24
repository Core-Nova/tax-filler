package bg.taxfiller.filing

import bg.taxfiller.validation.Egn
import bg.taxfiller.validation.Eik
import bg.taxfiller.validation.Iban
import bg.taxfiller.validation.Lnch
import java.math.BigDecimal
import java.time.LocalDate
import java.time.format.DateTimeParseException

/** A value the user typed or confirmed is not acceptable; [code] is the stable error code. */
class InvalidFieldValue(
    val code: String,
) : RuntimeException(code)

/**
 * Checks a value by the field type the rule pack declares (text, money, date, year, eik, egn, iban,
 * checkbox, choice) and returns it in the form that is stored: money as a decimal string with two places,
 * dates as ISO text, identifiers without spaces.
 */
object FieldValues {
    private val MONEY = Regex("^\\d{1,13}(\\.\\d{1,2})?$")
    private const val MAX_TEXT = 500

    fun normalize(
        type: String,
        raw: Any?,
        options: Collection<String> = emptyList(),
    ): Any =
        when (type) {
            "money" -> {
                val s = (raw as? String)?.trim()
                if (s == null || !MONEY.matches(s)) throw InvalidFieldValue("invalid_money")
                BigDecimal(s).setScale(2).toPlainString()
            }
            "year" -> {
                val s = (raw as? String ?: (raw as? Int)?.toString())?.trim()
                if (s == null || !Regex("^(19|20)\\d{2}$").matches(s)) throw InvalidFieldValue("invalid_year")
                s
            }
            "date" -> {
                try {
                    LocalDate.parse((raw as? String)?.trim() ?: throw InvalidFieldValue("invalid_date")).toString()
                } catch (_: DateTimeParseException) {
                    throw InvalidFieldValue("invalid_date")
                }
            }
            "egn" -> {
                val s = text(raw, "invalid_egn").filter { !it.isWhitespace() }
                if (!Egn.isValid(s) && !Lnch.isValid(s)) throw InvalidFieldValue("invalid_egn")
                s
            }
            "eik" -> {
                val s = text(raw, "invalid_eik").filter { !it.isWhitespace() }
                if (!Eik.isValid(s)) throw InvalidFieldValue("invalid_eik")
                s
            }
            "iban" -> {
                val s = Iban.normalise(text(raw, "invalid_iban"))
                if (!Iban.isValid(s)) throw InvalidFieldValue("invalid_iban")
                s
            }
            "checkbox" ->
                when (raw) {
                    is Boolean -> raw
                    "true" -> true
                    "false" -> false
                    else -> throw InvalidFieldValue("invalid_checkbox")
                }
            "choice" -> {
                val s = text(raw, "invalid_choice").trim()
                if (s !in options) throw InvalidFieldValue("invalid_choice")
                s
            }
            "text" -> {
                val s = text(raw, "invalid_text").trim()
                if (s.isEmpty() || s.length > MAX_TEXT) throw InvalidFieldValue("invalid_text")
                s
            }
            else -> throw InvalidFieldValue("unknown_field_type")
        }

    private fun text(
        raw: Any?,
        code: String,
    ): String = raw as? String ?: throw InvalidFieldValue(code)

    /** True for the "nothing typed" values: null or blank text. */
    fun isBlank(raw: Any?): Boolean = raw == null || (raw is String && raw.isBlank())
}
