package bg.taxfiller.jurisdictions.bg.y2026

/**
 * What the computation does not cover. Each case leaves a hook: an issue that routes the case to an accountant
 * (income from abroad, a non-resident). Sales (H18) are computed by [SalesBuilder2026] and the self-insured balance
 * (H16) by [Equalisation2026]; the issues they cannot avoid are raised there.
 */
object ScopeChecks2026 {
    fun check(run: Run2026) {
        residence(run)
        if (run.includes("S1", "abroad")) run.error("abroad_needs_accountant", "answer:S1")
        // proof of tax paid abroad (Appendix 9) is kept for the accountant: the engine computes no foreign income or credit yet
        run.itemsOf(FOREIGN_TAX_PROOF).forEach { run.warning("foreign_tax_not_computed", "item:${it.id}") }
    }

    private const val FOREIGN_TAX_PROOF = "foreign_tax_proof"

    private fun residence(run: Run2026) {
        if (run.eq("S2", "no")) run.error("non_resident_not_supported", "answer:S2")
        if (run.eq("S2", "unsure")) run.warning("resident_unsure", "answer:S2")
    }
}
