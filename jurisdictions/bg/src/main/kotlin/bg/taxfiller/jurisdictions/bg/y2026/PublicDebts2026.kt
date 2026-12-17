package bg.taxfiller.jurisdictions.bg.y2026

/**
 * Public debts subject to enforced collection (чл. 23, ал. 2 ЗДДФЛ) block every relief and the cashless
 * relief. The blocked keys are the parameter `relief.blocked_by_public_debts` (relief keys and [CASHLESS]);
 * the answer is S4: "no" is debt-free, "yes" blocks, "unsure" blocks until it is clear.
 * The early-filing discount has its own S4 condition in [TaxStep2026].
 */
internal object PublicDebts2026 {
    /** Key of the cashless-payment relief (чл. 22д) in the blocked list; it is a credit, not an entry of `relief.order`. */
    const val CASHLESS = "cashless_credit"

    /** True when [key] is on the blocked list and the person is not debt-free; then a warning is recorded. */
    fun blocks(
        run: Run2026,
        key: String,
    ): Boolean {
        if (key !in run.params.list("relief.blocked_by_public_debts")) return false
        if (run.eq("S4", "no")) return false
        run.warning(if (run.eq("S4", "yes")) "relief_blocked_public_debts" else "public_debts_unsure", "answer:S4")
        return true
    }
}
