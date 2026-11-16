package bg.taxfiller.engine.rules.y2026

import bg.taxfiller.engine.Text
import bg.taxfiller.engine.model.Relief
import bg.taxfiller.engine.model.Step
import bg.taxfiller.engine.rules.Money
import java.math.BigDecimal

data class ReliefResult(
    val reliefs: List<Relief>,
    val taxableBase: BigDecimal,
)

private class Applied(
    val rule: ReliefRule,
    val claim: ReliefClaim,
    val allowed: BigDecimal,
)

/**
 * Step 5 of the 2026 order: reliefs in the order of the parameter `relief.order`. Each is cut to its
 * cap and to what is left of the base, so the running base never goes below zero; what is unused is lost.
 * Relief the employer already applied (annual reconciliation) is kept once, never added again.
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
        val blocked = run.params.list("relief.blocked_by_public_debts").toSet()
        var running = totalBase
        val applied = mutableListOf<Applied>()
        for (key in order) {
            val rule = byKey.getValue(key)
            val claim = claimOf(rule, key in blocked, running) ?: continue
            val allowed = Money.round(Money.min(Money.min(claim.claimed, claim.cap), running)).max(Money.zero())
            running -= allowed
            applied += Applied(rule, claim, allowed)
        }
        return assemble(totalBase, applied, employer)
    }

    private fun claimOf(
        rule: ReliefRule,
        blockedByDebts: Boolean,
        running: BigDecimal,
    ): ReliefClaim? {
        if (!rule.applies(run)) return null
        if (blockedByDebts && !debtFree()) return null
        return rule.claim(run, running)
    }

    /** True only when the person said there are no public debts; "yes" blocks, "not sure" blocks until it is clear. */
    private fun debtFree(): Boolean {
        if (run.eq("S4", "no")) return true
        run.warning(if (run.eq("S4", "yes")) "relief_blocked_public_debts" else "public_debts_unsure", "answer:S4")
        return false
    }

    private fun assemble(
        totalBase: BigDecimal,
        applied: List<Applied>,
        employer: IncomeResult,
    ): ReliefResult {
        val employerPart = Money.min(Money.round(employer.employerApplied), totalBase)
        var pool = employerPart
        var reduction = employerPart
        val reliefs = mutableListOf<Relief>()
        if (employerPart.signum() > 0) {
            reliefs +=
                Relief(
                    "employer_applied",
                    EMPLOYER_ARTICLE,
                    Money.round(employer.employerApplied),
                    employerPart,
                    Money.zero(),
                    employer.employerRefs,
                )
            run.steps +=
                step(
                    "relief.employer_applied",
                    Messages2026.step("relief.employer_applied"),
                    employerPart,
                    EMPLOYER_ARTICLE,
                    employer.employerRefs,
                )
        }
        for (a in applied) {
            val already = Money.min(pool, a.allowed)
            pool -= already
            reduction += a.allowed - already
            val article = run.params.article(a.rule.articleKey)
            reliefs += Relief(a.rule.key, article, Money.round(a.claim.claimed), a.allowed, already, a.claim.refs)
            run.steps += step("relief.${a.rule.key}", Messages2026.stepRelief(a.rule.key), a.allowed, article, a.claim.refs)
        }
        val taxable = (totalBase - reduction).max(Money.zero())
        run.steps +=
            Step(
                "base.taxable",
                Messages2026.step("base.taxable"),
                taxable,
                null,
                run.steps.map { it.id }.filter { it.startsWith("relief.") } + BASE_TOTAL,
                run.incomeRefs,
            )
        return ReliefResult(reliefs, taxable)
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
        private const val EMPLOYER_ARTICLE = "ЗДДФЛ чл. 45, ал. 1"
    }
}
