package bg.taxfiller.filing

import bg.taxfiller.filing.model.Identifiers
import bg.taxfiller.jurisdiction.IdentifierKind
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
 * dates as ISO text, identifiers in their scheme's form. The identifier types are checked by the schemes of the case's
 * country ([Identifiers], from its adapter, CY11): `egn` is a personal number, `eik` a company number, `iban` a bank
 * account, whatever the country calls them; the code of a bad one stays `invalid_<type>`.
 */
object FieldValues {
    private val MONEY = Regex("^\\d{1,13}(\\.\\d{1,2})?$")
    private const val MAX_TEXT = 500

    /** The pack's identifier field types and the neutral kind each is. */
    private val IDENTIFIER_TYPES =
        mapOf("egn" to IdentifierKind.PERSONAL_ID, "eik" to IdentifierKind.COMPANY_ID, "iban" to IdentifierKind.IBAN)

    fun normalize(
        type: String,
        raw: Any?,
        identifiers: Identifiers,
        options: Collection<String> = emptyList(),
    ): Any = IDENTIFIER_TYPES[type]?.let { identifier(type, it, raw, identifiers) } ?: value(type, raw, options)

    private fun identifier(
        type: String,
        kind: IdentifierKind,
        raw: Any?,
        identifiers: Identifiers,
    ): String = identifiers.normalise(kind, text(raw, "invalid_$type")) ?: throw InvalidFieldValue("invalid_$type")

    private fun value(
        type: String,
        raw: Any?,
        options: Collection<String>,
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
