package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdictions.bg.Money
import bg.taxfiller.jurisdictions.bg.model.Equalisation
import bg.taxfiller.jurisdictions.bg.model.EqualisationMonth
import bg.taxfiller.jurisdictions.bg.model.Income
import bg.taxfiller.jurisdictions.bg.model.IncomeCategory
import bg.taxfiller.jurisdictions.bg.model.InsurableLimit
import bg.taxfiller.jurisdictions.bg.model.Step
import java.math.BigDecimal

/** The incomes after the contributions of the year were taken off them, the equalisation table, and its steps. */
data class EqualisationResult(
    val incomes: List<Income>,
    val equalisation: Equalisation?,
    val steps: List<Step>,
)

/** What the person insures themselves for (F3A) and the rates that go with it; [sickness] adds its own line to the balance. */
private enum class InsuranceKind(
    val answer: String,
    val pension: Boolean,
    val sickness: Boolean,
) {
    PENSION_HEALTH("pension_health", true, false),
    SICKNESS("sickness", true, true),
    HEALTH_ONLY("health_only", false, false),
}

/** The contributions on one insurable income, per fund. */
private class Contributions(
    val pension: BigDecimal,
    val health: BigDecimal,
    val sickness: BigDecimal?,
) {
    val total: BigDecimal get() = pension + health + (sickness ?: BigDecimal.ZERO)
}

/** The limits of one month's self-insured income; [employment]: narrowed by employment in the same month. */
private class MonthLimits(
    val lower: BigDecimal,
    val upper: BigDecimal,
    val employment: Boolean,
)

/**
 * The yearly contribution balance of a self-insured person (H16), in the order of the skill
 * bg-social-security-self-insured: the year's taxable income from the activity (after statutory expenses) is spread
 * evenly over the months of insurance, each month is held between its own minimum and maximum (КСО чл. 6, ал. 9; L3-05), and
 * the months are added up. Contributions due on that, at the rates of the chosen kind of insurance (F3A; L3-07), less
 * the advance contributions paid ([SelfInsuredMonths2026]), are the balance. All contributions due for the year
 * reduce the base of the freelance income.
 *
 * With employment in the year the limits need the employment's insurable income of each month ([EmploymentMonths2026]): it takes
 * its part of the month's maximum first (КСО чл. 6, ал. 11). Without it the maxima of the year less the employment income stand
 * in for them, as an estimate a WARNING sends to an accountant (L3-06). A registered farmer's unprocessed produce has no final insurable income (КСО чл. 6, ал. 10; L3-04): no balance,
 * and only the advance contributions reduce the base; next to other activities a WARNING asks for an accountant.
 */
class Equalisation2026(
    private val run: Run2026,
) {
    private val months = SelfInsuredMonths2026(run)
    private val employed = EmploymentMonths2026(run)

    fun apply(incomes: List<Income>): EqualisationResult {
        if (run.eq("F3", "unsure")) run.warning("selfinsured_unsure", "answer:F3")
        val none = EqualisationResult(incomes, null, emptyList())
        if (!run.eq("F3", "yes")) return none
        val byMonth = employed.read()
        val table = months.read()?.map { it.copy(employmentIncome = byMonth?.get(it.month)) } ?: return none
        val kind = kind()
        val activities = incomes.filter { it.category == IncomeCategory.FREELANCE }
        val farming = activities.filter { it.code in run.params.list("selfinsured.codes.no_final") }
        if (farming.isNotEmpty()) return advanceOnly(incomes, table, kind, farming.size < activities.size)
        val equalisation = compute(table, kind, incomes, estimate = byMonth == null)
        return EqualisationResult(deduct(incomes, equalisation.contributionsDue), equalisation, steps(equalisation))
    }

    /** The answer F3A; a case from before the question is computed for pension and health, with a warning. */
    private fun kind(): InsuranceKind {
        val answer = run.answer("F3A")?.toString()
        val kind = InsuranceKind.entries.firstOrNull { it.answer == answer }
        if (kind == null) run.warning("selfinsured_kind_missing", "answer:F3")
        return kind ?: InsuranceKind.PENSION_HEALTH
    }

    /** No yearly balance and no form 2004: the advance contributions are the ones owed. */
    private fun advanceOnly(
        incomes: List<Income>,
        table: List<EqualisationMonth>,
        kind: InsuranceKind,
        mixed: Boolean,
    ): EqualisationResult {
        val refs = refsOf(incomes.filter { it.category == IncomeCategory.FREELANCE })
        if (mixed) run.warning("selfinsured_farming_mixed", refs)
        val paid = contributions(table.sumOf { it.advanceIncome }, kind).total
        val article = run.params.article("selfinsured.codes.no_final")
        val step = Step("selfinsured.advance", run.messages.step("selfinsured.advance"), paid, article, emptyList(), refs)
        return EqualisationResult(deduct(incomes, paid), null, listOf(step))
    }

    private fun refsOf(incomes: List<Income>): List<String> = listOf("answer:F3") + months.refs() + incomes.map { "income:${it.id}" }

    private fun compute(
        table: List<EqualisationMonth>,
        kind: InsuranceKind,
        incomes: List<Income>,
        estimate: Boolean,
    ): Equalisation {
        val activity = incomes.filter { it.category == IncomeCategory.FREELANCE }.sumOf { it.gross - it.statutoryExpenses }
        val employment = incomes.filter { it.category == IncomeCategory.EMPLOYMENT }.sumOf { it.gross }
        val maximum = table.sumOf { it.maximum }
        val estimated = estimate && employment.signum() > 0
        val (insurable, limit) = if (estimated) estimated(activity, maximum, employment) else monthly(activity, table)
        val due = contributions(insurable, kind)
        val paid = contributions(table.sumOf { it.advanceIncome }, kind).total
        return Equalisation(
            months = table,
            activityIncome = Money.round(activity),
            employmentIncome = Money.round(employment),
            minimumTotal = Money.round(table.sumOf { it.minimum }),
            maximumTotal = Money.round(maximum),
            insurableIncome = Money.round(insurable),
            limit = limit,
            pensionDue = due.pension,
            healthDue = due.health,
            sicknessDue = due.sickness,
            contributionsDue = due.total,
            advancePaid = paid,
            balance = Money.round(due.total - paid),
            refs = refsOf(incomes.filter { it.category in COUNTED }) + employed.refs(),
        )
    }

    /**
     * The activity income in equal parts over the months, each part held between the lower and the upper limit of its month.
     * The months no limit touches are added as one share of the year, so no cent is lost by rounding a month.
     */
    private fun monthly(
        activity: BigDecimal,
        table: List<EqualisationMonth>,
    ): Pair<BigDecimal, InsurableLimit> {
        val size = BigDecimal(table.size)
        val limits = table.map(::limitsOf)
        val above = limits.filter { activity > it.upper * size }
        val below = limits.filter { activity < it.lower * size }
        val free = BigDecimal(table.size - above.size - below.size)
        val insurable = above.sumOf { it.upper } + below.sumOf { it.lower } + Money.ratio(activity, free, size)
        if (below.any { it.employment }) run.warning("selfinsured_employment_minimum", employed.refs())
        val limit =
            when {
                above.any { it.employment } -> InsurableLimit.EMPLOYMENT
                above.isNotEmpty() -> InsurableLimit.MAXIMUM
                below.isNotEmpty() -> InsurableLimit.MINIMUM
                else -> InsurableLimit.NONE
            }
        return Money.round(insurable) to limit
    }

    /**
     * What the self-insured income of a month may be: the employment takes its part of the maximum first, never leaving less than
     * zero (КСО чл. 6, ал. 11). Whether the minimum applies in a month with employment is open, so the pack says it
     * (`selfinsured.employment_minimum`); it never asks for more than what is left of the maximum.
     */
    private fun limitsOf(month: EqualisationMonth): MonthLimits {
        val employment = month.employmentIncome ?: BigDecimal.ZERO
        if (employment.signum() == 0) return MonthLimits(month.minimum, month.maximum, false)
        val upper = (month.maximum - employment).max(BigDecimal.ZERO)
        val applies = run.params.text("selfinsured.employment_minimum") == "applies"
        return MonthLimits(if (applies) month.minimum.min(upper) else BigDecimal.ZERO, upper, true)
    }

    /** Employment not given by month: the maxima of the self-insured months less the employment income of the year, and no minimum. */
    private fun estimated(
        activity: BigDecimal,
        maximum: BigDecimal,
        employment: BigDecimal,
    ): Pair<BigDecimal, InsurableLimit> {
        run.params.text("selfinsured.employment_cap")
        run.warning("selfinsured_employment_estimate", "answer:F3")
        val upper = (maximum - employment).max(BigDecimal.ZERO)
        return if (activity > upper) upper to InsurableLimit.EMPLOYMENT else activity to InsurableLimit.NONE
    }

    private fun contributions(
        base: BigDecimal,
        kind: InsuranceKind,
    ) = Contributions(
        pension = if (kind.pension) contribution(base, "selfinsured.rate.pension") else Money.zero(),
        health = contribution(base, "selfinsured.rate.health"),
        sickness = if (kind.sickness) contribution(base, "selfinsured.rate.sickness") else null,
    )

    private fun contribution(
        base: BigDecimal,
        rateKey: String,
    ): BigDecimal = Money.round(Money.percentOf(base, run.params.number(rateKey)))

    /** The contributions of the year come off the freelance incomes one after the other, never below zero on one income. */
    private fun deduct(
        incomes: List<Income>,
        due: BigDecimal,
    ): List<Income> {
        var left = due
        return incomes.map {
            if (it.category != IncomeCategory.FREELANCE) return@map it
            val take = Money.min(left, it.taxable)
            left -= take
            it.copy(contributions = Money.round(it.contributions + take), taxable = Money.round(it.taxable - take))
        }
    }

    private fun steps(e: Equalisation): List<Step> {
        val maxArticle = run.params.article("selfinsured.income.max")
        val rateArticle = run.params.article("selfinsured.rate.pension")
        return listOf(
            Step("selfinsured.insurable", run.messages.step("selfinsured.insurable"), e.insurableIncome, maxArticle, emptyList(), e.refs),
            Step(
                "selfinsured.due",
                run.messages.step("selfinsured.due"),
                e.contributionsDue,
                rateArticle,
                listOf("selfinsured.insurable"),
                e.refs,
            ),
            Step(
                "selfinsured.balance",
                run.messages.step("selfinsured.balance"),
                e.balance,
                rateArticle,
                listOf("selfinsured.due"),
                e.refs,
            ),
        )
    }

    companion object {
        private val COUNTED = setOf(IncomeCategory.FREELANCE, IncomeCategory.EMPLOYMENT)
    }
}
