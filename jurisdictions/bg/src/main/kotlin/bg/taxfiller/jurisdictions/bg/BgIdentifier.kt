package bg.taxfiller.jurisdictions.bg

import bg.taxfiller.jurisdiction.IdentifierCheck
import bg.taxfiller.jurisdiction.IdentifierKind
import bg.taxfiller.jurisdiction.IdentifierValidator
import bg.taxfiller.validation.Iban

/**
 * One Bulgarian identifier scheme behind the neutral [IdentifierValidator]. The check digits are this module's ([Egn],
 * [Lnch], [Eik], since CY11) and the country-neutral IBAN of libs/validation; services reach them only through
 * `JurisdictionRegistry.identifierValidators`. Numbers are stored without any white space, an IBAN without spaces and in
 * upper case. Never logs or returns the value it checks, except the normalised form of a valid one.
 */
class BgIdentifier(
    override val kind: IdentifierKind,
    override val scheme: String,
    private val isValid: (String) -> Boolean,
    private val normalise: (String) -> String = ::digitsOnly,
) : IdentifierValidator {
    override fun check(raw: String): IdentifierCheck {
        val value = normalise(raw)
        return if (isValid(value)) IdentifierCheck.Valid(value) else IdentifierCheck.Invalid(INVALID_CHECKSUM)
    }

    /** The Bulgarian schemes. */
    companion object {
        /** The reason of every invalid result: wrong shape or check digit (the two are not told apart). */
        const val INVALID_CHECKSUM = "invalid_checksum"

        /** A number as typed, without any white space (`8001 010008` is `8001010008`). */
        fun digitsOnly(raw: String): String = raw.filterNot { it.isWhitespace() }

        /** ЕГН (a citizen's personal number), ЛНЧ (a foreigner's), ЕИК/БУЛСТАТ (a company's) and the IBAN of a refund. */
        fun all(): List<IdentifierValidator> =
            listOf(
                BgIdentifier(IdentifierKind.PERSONAL_ID, "egn", Egn::isValid),
                BgIdentifier(IdentifierKind.PERSONAL_ID, "lnch", Lnch::isValid),
                BgIdentifier(IdentifierKind.COMPANY_ID, "eik", Eik::isValid),
                BgIdentifier(IdentifierKind.IBAN, "iban", Iban::isValid, Iban::normalise),
            )
    }
}
