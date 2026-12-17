package bg.taxfiller.jurisdictions.bg

import bg.taxfiller.jurisdiction.IdentifierCheck
import bg.taxfiller.jurisdiction.IdentifierKind
import bg.taxfiller.jurisdiction.IdentifierValidator
import bg.taxfiller.validation.Egn
import bg.taxfiller.validation.Eik
import bg.taxfiller.validation.Iban
import bg.taxfiller.validation.Lnch

/**
 * One Bulgarian identifier scheme behind the neutral [IdentifierValidator]. The check digits are libs/validation's
 * (`Egn`, `Lnch`, `Eik`, `Iban`), which filing-service and the scanner rules use today; CY11 moves them into this module.
 * Never logs or returns the value it checks, except the normalised form of a valid one.
 */
class BgIdentifier(
    override val kind: IdentifierKind,
    override val scheme: String,
    private val isValid: (String) -> Boolean,
    private val normalise: (String) -> String = { it.trim() },
) : IdentifierValidator {
    override fun check(raw: String): IdentifierCheck {
        val value = normalise(raw)
        return if (isValid(value)) IdentifierCheck.Valid(value) else IdentifierCheck.Invalid(INVALID_CHECKSUM)
    }

    /** The Bulgarian schemes. */
    companion object {
        /** The reason of every invalid result: wrong shape or check digit (the two are not told apart). */
        const val INVALID_CHECKSUM = "invalid_checksum"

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
