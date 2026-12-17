package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdiction.CalculationInput
import bg.taxfiller.jurisdiction.CaseDocumentItem
import bg.taxfiller.jurisdiction.EstimateRequest

/**
 * Turns the few numbers of a quick estimate into a case the 2026 calculator understands: the questions
 * of the 2026 pack answered the way a resident with no public debts would, and one typed item per
 * income. Which question means what is year-specific, so it lives with the year's calculator.
 */
object EstimateCase2026 {
    private const val NO = "no"
    private const val YES = "yes"
    private const val NONE = "none"
    private const val ZERO_AMOUNT = "0"

    /**
     * Names in an [EstimateRequest]: amounts `employmentTaxable`, `employmentTaxWithheld`, `freelanceGross`, `rentGross`,
     * `rentTaxPaid`, `otherReliefs` (the fields of tax-engine's `/v1/estimate` body) and the count `children`.
     */
    private const val CHILDREN = "children"

    fun build(input: EstimateRequest): CalculationInput {
        val answers = baseAnswers().toMutableMap()
        val details = mutableMapOf<String, String?>()
        val items = mutableListOf<CaseDocumentItem>()
        val sources = mutableListOf<String>()
        employment(input, answers, items, sources)
        freelance(input, answers, sources)
        rent(input, answers, sources)
        answers["S1"] = sources.ifEmpty { listOf(NONE) }
        children(input, answers, details)
        otherReliefs(input, answers, details)
        return CalculationInput(answers = answers, items = items, details = details)
    }

    /** An amount as the decimal text the questions and items hold, or null when the request does not carry it. */
    private fun EstimateRequest.text(name: String): String? = amounts[name]?.toPlainString()

    /** A resident, no public debts, none of the reliefs: the cases the estimate does not ask about. */
    private fun baseAnswers(): Map<String, Any?> =
        listOf("L3", "L4", "L5", "L6", "L7", "L8", "L9", "L10").associateWith<String, Any?> { NO } +
            mapOf("S2" to YES, "S3" to NO, "S4" to NO)

    private fun employment(
        input: EstimateRequest,
        answers: MutableMap<String, Any?>,
        items: MutableList<CaseDocumentItem>,
        sources: MutableList<String>,
    ) {
        if (input.text("employmentTaxable") == null && input.text("employmentTaxWithheld") == null) return
        sources += "employed"
        answers["E1"] = "1"
        val fields =
            mapOf(
                "taxable_income" to (input.text("employmentTaxable") ?: ZERO_AMOUNT),
                "tax_total" to (input.text("employmentTaxWithheld") ?: ZERO_AMOUNT),
            )
        items += CaseDocumentItem("estimate-employer", "sb_45_1", "TYPED", fields)
    }

    /** Freelance income with no payer document is the typed F5 answer: civil contracts, paid by private people, no advance tax. */
    private fun freelance(
        input: EstimateRequest,
        answers: MutableMap<String, Any?>,
        sources: MutableList<String>,
    ) {
        val gross = input.text("freelanceGross") ?: return
        sources += "freelance"
        answers["F1"] = "civil"
        answers["F2"] = listOf("individuals")
        answers["F3"] = NO
        answers["F4"] = NONE
        answers["F5"] = gross
    }

    private fun rent(
        input: EstimateRequest,
        answers: MutableMap<String, Any?>,
        sources: MutableList<String>,
    ) {
        val gross = input.text("rentGross") ?: return
        sources += "rent"
        answers["R1"] = "1"
        answers["R2"] = "individual"
        answers["R3"] = gross
        answers["R5"] = NO
        val paid = input.text("rentTaxPaid")
        answers["R4"] = if (paid == null) NONE else "all"
        if (paid != null) answers["R4A"] = paid
    }

    private fun children(
        input: EstimateRequest,
        answers: MutableMap<String, Any?>,
        details: MutableMap<String, String?>,
    ) {
        val count = input.counts[CHILDREN] ?: 0
        if (count <= 0) return
        answers["S3"] = YES
        answers["L1"] = NO
        answers["L2"] = NO
        details["children.count"] = count.toString()
    }

    private fun otherReliefs(
        input: EstimateRequest,
        answers: MutableMap<String, Any?>,
        details: MutableMap<String, String?>,
    ) {
        val paid = input.text("otherReliefs") ?: return
        answers["L4"] = YES
        details["relief.voluntary_pension"] = paid
    }
}
