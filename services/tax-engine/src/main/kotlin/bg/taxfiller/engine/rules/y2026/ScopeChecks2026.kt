package bg.taxfiller.engine.rules.y2026

/**
 * What the first release does not compute. Each case leaves a hook: an issue that routes the case to
 * an accountant (abroad, taxable sales) or tells that a later item will fill the gap (equalisation).
 */
object ScopeChecks2026 {
    fun check(run: Run2026) {
        residence(run)
        if (run.includes("S1", "abroad")) run.error("abroad_needs_accountant", "answer:S1")
        if (run.includes("S1", "sale") && salesAreTaxable(run)) run.error("sales_needs_accountant", "answer:P1")
        if (run.eq("F3", "yes")) run.warning("equalisation_not_computed", "answer:F3")
    }

    private fun residence(run: Run2026) {
        if (run.eq("S2", "no")) run.error("non_resident_not_supported", "answer:S2")
        if (run.eq("S2", "unsure")) run.warning("resident_unsure", "answer:S2")
    }

    /**
     * A sale is taxable unless the answers show it is exempt (чл. 13): property held over five years,
     * one home held over three years, a vehicle held over a year. Shares and other things are not told apart here.
     */
    private fun salesAreTaxable(run: Run2026): Boolean {
        val kinds = (run.answer("P1") as? Collection<*>)?.map { it.toString() }
        if (kinds == null) {
            run.error("answer_missing", "answer:P1")
            return false
        }
        return kinds.any { !exempt(run, it) }
    }

    private fun exempt(
        run: Run2026,
        kind: String,
    ): Boolean =
        when (kind) {
            "realestate" ->
                run.eq("P2", "gt5") || (run.eq("P2", "3to5") && run.eq("P3", "yes") && run.eq("P3A", "yes"))
            "vehicle" -> run.eq("P6", "yes")
            else -> false
        }
}
