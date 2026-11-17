package bg.taxfiller.engine.rules.y2026

/**
 * What the computation does not cover. Each case leaves a hook: an issue that routes the case to an accountant
 * (income from abroad, a non-resident). Sales (H18) are computed by [SalesBuilder2026] and the self-insured balance
 * (H16) by [Equalisation2026]; the issues they cannot avoid are raised there.
 */
object ScopeChecks2026 {
    fun check(run: Run2026) {
        residence(run)
        if (run.includes("S1", "abroad")) run.error("abroad_needs_accountant", "answer:S1")
    }

    private fun residence(run: Run2026) {
        if (run.eq("S2", "no")) run.error("non_resident_not_supported", "answer:S2")
        if (run.eq("S2", "unsure")) run.warning("resident_unsure", "answer:S2")
    }
}
