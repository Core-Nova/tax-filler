package bg.taxfiller.filing.service

import bg.taxfiller.filing.InvalidFieldValue
import bg.taxfiller.filing.model.HomeAddress
import bg.taxfiller.filing.model.SpouseDetails
import org.springframework.stereotype.Component

/**
 * Checks the personal data Appendix 10 asks for and the engine never sees: the spouse of the young-family relief (Part V
 * т. 3 and т. 6) and the address of the repaired home (Part VIII т. 3). Problems are reported by path (`spouse.personalId`,
 * `repairedHome.postcode`); values are never echoed. An object with nothing in it counts as not given.
 */
@Component
class ReliefPartyValidator {
    internal fun spouse(
        raw: SpouseDetails?,
        errors: FieldErrors,
    ): SpouseDetails? {
        if (raw == null || raw == SpouseDetails()) return null
        return SpouseDetails(
            firstName = errors.check("spouse.firstName") { PersonFields.requiredName(raw.firstName) },
            middleName = errors.check("spouse.middleName") { PersonFields.name(raw.middleName) },
            lastName = errors.check("spouse.lastName") { PersonFields.requiredName(raw.lastName) },
            personalId =
                errors.check("spouse.personalId") {
                    PersonFields.personalId(raw.personalId) ?: throw InvalidFieldValue("required")
                },
            loanSignedBy = errors.check("spouse.loanSignedBy") { optionalChoice(raw.loanSignedBy, SIGNERS, "invalid_choice") },
        )
    }

    internal fun repairedHome(
        raw: HomeAddress?,
        errors: FieldErrors,
    ): HomeAddress? {
        if (raw == null || raw == HomeAddress()) return null
        return HomeAddress(
            region = errors.check("repairedHome.region") { shortText(raw.region) },
            municipality = errors.check("repairedHome.municipality") { shortText(raw.municipality) },
            settlement = errors.check("repairedHome.settlement") { shortText(raw.settlement) ?: throw InvalidFieldValue("required") },
            postcode = errors.check("repairedHome.postcode") { postcode(raw.postcode) },
            street = errors.check("repairedHome.street") { street(raw.street) ?: throw InvalidFieldValue("required") },
        )
    }

    private fun shortText(raw: String?): String? = PersonFields.text(raw)?.also { PersonFields.limit(it, MAX_TEXT, "invalid_text") }

    private fun street(raw: String?): String? = PersonFields.text(raw)?.also { PersonFields.limit(it, MAX_STREET, "invalid_address") }

    /** A Bulgarian postcode: four digits (the home is in Bulgaria, чл. 22е, ал. 1, т. 1). */
    private fun postcode(raw: String?): String? =
        PersonFields.text(raw)?.also { if (!POSTCODE.matches(it)) throw InvalidFieldValue("invalid_postcode") }

    private fun optionalChoice(
        raw: String?,
        allowed: Set<String>,
        code: String,
    ): String? = PersonFields.text(raw)?.also { if (it !in allowed) throw InvalidFieldValue(code) }

    private companion object {
        const val MAX_TEXT = 100
        const val MAX_STREET = 200
        val POSTCODE = Regex("^[0-9]{4}$")

        /** Appendix 10 Part V т. 3: the mortgage contract was signed by the declarant, the spouse, or both. */
        val SIGNERS = setOf("self", "spouse", "both")
    }
}
