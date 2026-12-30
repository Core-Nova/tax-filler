package bg.taxfiller.jurisdictions.bg.y2026

/**
 * What the computation does not cover. Each case leaves a hook: an issue that routes the case to an accountant
 * (income from abroad, a non-resident). Sales (H18) are computed by [SalesBuilder2026] and the self-insured balance
 * (H16) by [Equalisation2026]; the issues they cannot avoid are raised there. Shares or property abroad and large loans are
 * declared whatever the income (чл. 50, ал. 1, т. 4 and 5; L3-10): their appendices are not prepared, so each is a
 * warning the person must confirm.
 */
object ScopeChecks2026 {
    fun check(run: Run2026) {
        residence(run)
        declaredAnyway(run)
        if (run.includes("S1", "abroad")) run.error("abroad_needs_accountant", "answer:S1")
        // proof of tax paid abroad (Appendix 9) is kept for the accountant: the engine computes no foreign income or credit yet
        run.itemsOf(FOREIGN_TAX_PROOF).forEach { run.warning("foreign_tax_not_computed", "item:${it.id}") }
    }

    /** S7, asked of everyone; A4 is the question it replaced for people with income from abroad. */
    private fun declaredAnyway(run: Run2026) {
        if (run.includes("S7", "holdings_abroad")) run.warning("holdings_abroad_not_prepared", "answer:S7")
        if (run.eq("A4", "yes")) run.warning("holdings_abroad_not_prepared", "answer:A4")
        if (run.includes("S7", "large_loan")) run.warning("loans_not_prepared", "answer:S7")
    }

    private const val FOREIGN_TAX_PROOF = "foreign_tax_proof"

    private fun residence(run: Run2026) {
        if (run.eq("S2", "no")) run.error("non_resident_not_supported", "answer:S2")
        if (run.eq("S2", "unsure")) run.warning("resident_unsure", "answer:S2")
    }
}
