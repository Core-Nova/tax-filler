package bg.taxfiller.jurisdictions.xt

import bg.taxfiller.jurisdiction.IdentifierCheck
import bg.taxfiller.jurisdiction.IdentifierKind
import bg.taxfiller.jurisdiction.IdentifierValidator

/**
 * The personal number of XT (fictional, scheme `xtin`): six digits, the last one the sum of the first five, each
 * weighted by its position (1 to 5), modulo 10. Spaces are dropped. Never logs the value.
 */
object XtIdentifier : IdentifierValidator {
    override val kind: IdentifierKind = IdentifierKind.PERSONAL_ID
    override val scheme: String = "xtin"

    private val SHAPE = Regex("[0-9]{6}")
    private const val BODY = 5
    private const val BASE = 10

    override fun check(raw: String): IdentifierCheck {
        val value = raw.replace(" ", "")
        if (!SHAPE.matches(value)) return IdentifierCheck.Invalid("invalid_format")
        return if (checkDigit(value.take(BODY)) == value.last().digitToInt()) {
            IdentifierCheck.Valid(value)
        } else {
            IdentifierCheck.Invalid("invalid_checksum")
        }
    }

    /** The check digit of the first five digits. */
    fun checkDigit(body: String): Int = body.mapIndexed { i, c -> (i + 1) * c.digitToInt() }.sum() % BASE
}
