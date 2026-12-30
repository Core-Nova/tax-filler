package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdictions.bg.Money
import bg.taxfiller.jurisdictions.bg.model.Relief
import bg.taxfiller.jurisdictions.bg.model.ReliefDocument
import bg.taxfiller.jurisdictions.bg.model.Step
import bg.taxfiller.jurisdictions.bg.model.Text
import java.math.BigDecimal

data class ReliefResult(
    val reliefs: List<Relief>,
    val taxableBase: BigDecimal,
    /** Form Part IV row 2: the total base minus [taxableBase]. */
    val total: BigDecimal,
)

private class Applied(
    val rule: ReliefRule,
    val claimed: BigDecimal,
    val allowed: BigDecimal,
    val already: BigDecimal,
    val refs: List<String>,
    val documents: List<ReliefDocument>,
    val split: Split,
)

/** The children reliefs shared with the other parent: what they used (Part VI row 4) and what is left for them. */
private class Split(
    val usedByOther: BigDecimal?,
    val remainder: BigDecimal?,
)

/**
 * Step 5 of the 2026 order: reliefs in the order of the parameter `relief.order`. Each is cut to its
 * cap and to what is left of the base, so the running base never goes below zero; what is unused is lost, except the
 * children reliefs of a first parent (L1 "no"): their unused part is the relief's `remainder`, which the other parent may
 * use in their own return (чл. 22в, ал. 4; чл. 22г, ал. 4), with a warning that names the amount. The order is our choice:
 * чл. 21 orders the tax bases, not the reliefs, and the act compares the relief with the sum of the bases, so whether
 * earlier reliefs may make the remainder larger is [verify] (L3-14).
 * Percentage caps are shares of the total base (form row 1); the allowed amount is cut to the running base.
 * A public debt blocks every relief ([PublicDebts2026]).
 *
 * Reliefs an employer applied (certificate rows 7 to 14, by type) are part of the same relief, never a second
 * one: the return recomputes the full relief (Appendix 10 Part VI and VII notes) and the employer's share shows
 * only through the lower tax withheld (row 20). So a relief's allowed amount is the larger of the person's claim
 * and the employer's amount, cut to the claim's cap (employer part + return part <= the cap), and `alreadyApplied`
 * is the employer's part of it. Without a claim (not asked, not answered, or blocked by public debts [verify]) the
 * employer's amount is kept as it is.
 */
class ReliefApplier2026(
    private val run: Run2026,
    rules: List<ReliefRule>,
) {
    private val byKey = rules.associateBy { it.key }

    init {
        require(byKey.size == rules.size) { "two relief rules with one key" }
    }

    fun apply(
        totalBase: BigDecimal,
        employer: IncomeResult,
    ): ReliefResult {
        val order = run.params.list("relief.order")
        check(order.toSet() == byKey.keys && order.size == byKey.size) { "relief.order and the relief rules differ" }
        var running = totalBase
        val applied = mutableListOf<Applied>()
        for (key in order) {
            val a = applyOne(byKey.getValue(key), totalBase, running, employer.employerReliefs[key]) ?: continue
            running -= a.allowed
            applied += a
        }
        return assemble(totalBase, applied)
    }

    private fun applyOne(
        rule: ReliefRule,
        totalBase: BigDecimal,
        running: BigDecimal,
        employer: EmployerRelief?,
    ): Applied? {
        val claim = claimOf(rule, totalBase)
        val fromEmployer = Money.round(employer?.amount ?: BigDecimal.ZERO)
        if (claim == null && fromEmployer.signum() == 0) return null
        val wanted = if (claim == null) fromEmployer else Money.min(claim.claimed.max(fromEmployer), claim.cap)
        val allowed = Money.round(Money.min(wanted, running)).max(Money.zero())
        if (claim != null && employer != null && fromEmployer > claim.cap) {
            // the employer applied more than this return allows: the difference comes back as tax to pay
            run.warning("employer_relief_above_allowed", employer.refs)
        }
        val claimed = Money.round(claim?.claimed?.max(fromEmployer) ?: fromEmployer)
        val refs = claim?.refs.orEmpty() + employer?.refs.orEmpty()
        val remainder = if (claim?.remainderPasses == true) remainderOf(rule, Money.round(wanted), allowed, refs) else null
        return Applied(
            rule,
            claimed,
            allowed,
            Money.min(fromEmployer, allowed),
            refs,
            claim?.documents.orEmpty(),
            Split(claim?.usedByOther?.let { Money.round(it) }, remainder),
        )
    }

    /**
     * What the base could not take of a relief that may pass to the other parent (Appendix 10 Part IX column 3 minus
     * column 4), with a warning that names the amount; null when the relief was used in full.
     */
    private fun remainderOf(
        rule: ReliefRule,
        wanted: BigDecimal,
        allowed: BigDecimal,
        refs: List<String>,
    ): BigDecimal? {
        val left = wanted - allowed
        if (left.signum() <= 0) return null
        val code = REMAINDER_CODES[rule.key] ?: return null
        val values = mapOf("amount" to left.toPlainString(), "used" to allowed.toPlainString(), "currency" to run.params.currency)
        run.warning(code, values, refs)
        return left
    }

    private fun claimOf(
        rule: ReliefRule,
        totalBase: BigDecimal,
    ): ReliefClaim? {
        if (!rule.applies(run)) return null
        if (PublicDebts2026.blocks(run, rule.key)) return null
        return rule.claim(run, totalBase)
    }

    private fun assemble(
        totalBase: BigDecimal,
        applied: List<Applied>,
    ): ReliefResult {
        val reliefs = mutableListOf<Relief>()
        for (a in applied) {
            val article = run.params.article(a.rule.articleKey)
            reliefs +=
                Relief(
                    key = a.rule.key,
                    article = article,
                    claimed = a.claimed,
                    allowed = a.allowed,
                    alreadyApplied = a.already,
                    refs = a.refs,
                    documents = a.documents,
                    usedByOther = a.split.usedByOther,
                    remainder = a.split.remainder,
                )
            run.steps += step("relief.${a.rule.key}", run.messages.stepRelief(a.rule.key), a.allowed, article, a.refs)
        }
        val taxable = (totalBase - applied.sumOf { it.allowed }).max(Money.zero())
        run.steps +=
            Step(
                "base.taxable",
                run.messages.step("base.taxable"),
                taxable,
                null,
                run.steps.map { it.id }.filter { it.startsWith("relief.") } + BASE_TOTAL,
                run.incomeRefs,
            )
        return ReliefResult(reliefs, taxable, totalBase - taxable)
    }

    private fun step(
        id: String,
        label: Text,
        value: BigDecimal,
        article: String?,
        refs: List<String>,
    ) = Step(id, label, value, article, listOf(BASE_TOTAL), refs)

    companion object {
        private const val BASE_TOTAL = "base.total"

        /** The reliefs whose unused part the other parent may use, and the warning that tells the person how much. */
        private val REMAINDER_CODES =
            mapOf(
                "children" to "relief_remainder_children",
                "children_disabled" to "relief_remainder_children_disabled",
            )
    }
}
