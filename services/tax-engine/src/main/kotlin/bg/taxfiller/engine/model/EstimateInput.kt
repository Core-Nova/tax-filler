package bg.taxfiller.engine.model

/**
 * The few numbers of an anonymous quick estimate. Money is a decimal string with at most 2 decimals; any
 * field may be left out. Nothing here identifies a person and nothing is stored or logged.
 */
data class EstimateInput(
    /** Required: a call without it is a 400 `tax_year_required`. */
    val taxYear: Int? = null,
    /** ISO 3166-1 alpha-2 (CY05); left out means the default country (BG). One without packs is 404 `jurisdiction_not_supported`. */
    val country: String? = null,
    /** Taxable income from employment, as on the employer's certificate. */
    val employmentTaxable: String? = null,
    val employmentTaxWithheld: String? = null,
    /** Gross income from civil contracts and freelance work with no payer document. */
    val freelanceGross: String? = null,
    /** Gross rent from a private person (the whole property, alone). */
    val rentGross: String? = null,
    /** Advance tax the person paid on that rent. */
    val rentTaxPaid: String? = null,
    val children: Int? = null,
    /** Voluntary pension or insurance paid; counted with its cap like any other claim. */
    val otherReliefs: String? = null,
) {
    /** The money fields by name, for the checks that must say which field is wrong (never the value). */
    fun moneyFields(): Map<String, String?> =
        mapOf(
            "employmentTaxable" to employmentTaxable,
            "employmentTaxWithheld" to employmentTaxWithheld,
            "freelanceGross" to freelanceGross,
            "rentGross" to rentGross,
            "rentTaxPaid" to rentTaxPaid,
            "otherReliefs" to otherReliefs,
        )
}
