package bg.taxfiller.filing.model

import bg.taxfiller.filing.TaxCase

/** What the taxpayer typed in "Your details", before validation. Blank text and missing values mean "not given". */
data class DetailsInput(
    val firstName: String?,
    val middleName: String?,
    val lastName: String?,
    val egn: String?,
    val iban: String?,
    val address: String?,
    val phone: String?,
    val email: String?,
    val details: Map<String, Any?>,
    /** `BG` or `EU_EEA`: where the person is resident for tax (form 2005/2006 т. 4, Appendix 10 Parts V and VIII т. 1). */
    val taxResidence: String? = null,
    /** The children of the declarations of forms 2005 and 2006; null or empty when none are given. */
    val children: List<ChildDetails>? = null,
    /** The spouse of Appendix 10 Part V (young-family relief); null when not given. */
    val spouse: SpouseDetails? = null,
    /** The address of the repaired home of Appendix 10 Part VIII т. 3; null when not given. */
    val repairedHome: HomeAddress? = null,
)

/**
 * The spouse for the young-family relief (чл. 22а): Appendix 10 Part V т. 6 (names, personal number; the form code 1 or 3
 * follows from the number) and т. 3 ([loanSignedBy]: `self`, `spouse` or `both` signed the mortgage contract). Whether the
 * spouse claims the relief is the answer L7B, which the engine reads; these personal data are stored only sealed, never
 * logged and never sent to the engine.
 */
data class SpouseDetails(
    val firstName: String? = null,
    val middleName: String? = null,
    val lastName: String? = null,
    /** ЕГН or ЛНЧ. */
    val personalId: String? = null,
    val loanSignedBy: String? = null,
)

/**
 * The address of the home whose repair is claimed (чл. 22е): Appendix 10 Part VIII т. 3.1 region, 3.2 municipality,
 * 3.3 town or village, 3.4 postcode, 3.5 street, number, block, entrance, flat. One per return: the relief is for one home.
 * Stored sealed like the person's own address.
 */
data class HomeAddress(
    val region: String? = null,
    val municipality: String? = null,
    val settlement: String? = null,
    val postcode: String? = null,
    val street: String? = null,
)

/** The other parent (or the other foster parent, relative or close person) of a child: form 2005/2006 т. 7. */
data class OtherParent(
    val firstName: String? = null,
    val middleName: String? = null,
    val lastName: String? = null,
    /** ЕГН, ЛНЧ or ЛН; may be unknown. */
    val personalId: String? = null,
)

/** The ТЕЛК/НЕЛК decision for a child with a disability of 50% or more (form 2006; a copy is attached only for the employer). */
data class DisabilityDecision(
    val number: String? = null,
    /** ISO date of the decision. */
    val date: String? = null,
    /** ISO date until which it is valid; null when given for life. */
    val validUntil: String? = null,
)

/**
 * One child of the declaration of form 2005 (and, when [disabled], of form 2006): Part II, т. 1 to 7. [role] is the
 * declarant's role on 31 December (т. 1 to 6): `parent`, `foster_parent`, `guardian`, `relative_family`,
 * `parent_after_divorce`, `parent_unmarried`. [residence] is `BG` or `EU_EEA` (т. 6.6, 6.7). [notInStateCare] is the
 * statement of т. 6.8. Personal data: stored only sealed, never logged, never sent to the engine.
 */
data class ChildDetails(
    val firstName: String? = null,
    val middleName: String? = null,
    val lastName: String? = null,
    val personalId: String? = null,
    /** ISO date; needed when the personal number is not an ЕГН. */
    val birthDate: String? = null,
    val residence: String? = null,
    val role: String? = null,
    val notInStateCare: Boolean? = null,
    val disabled: Boolean = false,
    val disabilityDecision: DisabilityDecision? = null,
    val otherParent: OtherParent? = null,
)

/** Validated "Your details". [details] holds the computation inputs: counts as integers, amounts with two places, both as text. */
data class TaxpayerDetails(
    val firstName: String? = null,
    val middleName: String? = null,
    val lastName: String? = null,
    val egn: String? = null,
    val iban: String? = null,
    val address: String? = null,
    val phone: String? = null,
    val email: String? = null,
    val details: Map<String, String> = emptyMap(),
    val taxResidence: String? = null,
    val children: List<ChildDetails> = emptyList(),
    val spouse: SpouseDetails? = null,
    val repairedHome: HomeAddress? = null,
) {
    /** True when nothing at all has been given. */
    val isEmpty: Boolean
        get() =
            listOf(firstName, middleName, lastName, egn, iban, address, phone, email, taxResidence).all { it == null } &&
                details.isEmpty() &&
                children.isEmpty() &&
                spouse == null &&
                repairedHome == null
}

/** What a read of the details shows: the stored values, or suggestions from documents while nothing is stored. */
data class DetailsView(
    val case: TaxCase,
    val details: TaxpayerDetails,
    val suggested: TaxpayerDetails?,
    /** True only for the owner in person who asked for it: the personal number is then shown whole. */
    val revealEgn: Boolean,
    /** True for the taxpayer in person (no delegate): suggestions from documents are then shown whole. */
    val ownerInPerson: Boolean = false,
)

/**
 * What forms 2005 and 2006 need, for submission-service to print them pre-filled: the declarant and the children of
 * the case at its current version. Personal numbers are whole only when [whole] (the owner in person).
 */
data class DeclarationsView(
    val case: TaxCase,
    val details: TaxpayerDetails,
    val whole: Boolean,
    /** The scheme of each valid personal number of [details] (for example `egn`), from the country's adapter (CY11). */
    val schemes: Map<String, String> = emptyMap(),
)
