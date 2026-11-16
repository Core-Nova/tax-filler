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
) {
    /** True when nothing at all has been given. */
    val isEmpty: Boolean
        get() =
            listOf(firstName, middleName, lastName, egn, iban, address, phone, email).all { it == null } && details.isEmpty()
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
