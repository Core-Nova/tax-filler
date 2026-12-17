package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdictions.bg.Money
import bg.taxfiller.jurisdictions.bg.model.Equalisation
import bg.taxfiller.jurisdictions.bg.model.EqualisationMonth
import bg.taxfiller.jurisdictions.bg.model.Income
import bg.taxfiller.jurisdictions.bg.model.IncomeCategory
import bg.taxfiller.jurisdictions.bg.model.InsurableLimit
import bg.taxfiller.jurisdictions.bg.model.Step
import java.math.BigDecimal
import java.time.LocalDate
import java.time.Month

/** The incomes after the contributions of the year were taken off them, the equalisation table, and its steps. */
data class EqualisationResult(
    val incomes: List<Income>,
    val equalisation: Equalisation?,
    val steps: List<Step>,
)

/**
 * The yearly contribution balance of a self-insured person (H16), in the order of the skill
 * bg-social-security-self-insured: the final insurable income is the year's taxable income from the activity (after
 * statutory expenses), held between the sum of the monthly minima and maxima (each month with its own, the 2026
 * values change in August), and reduced by income insured elsewhere. Contributions due on it, less the advance
 * contributions paid on the chosen monthly income (answers F6 and F7), are the balance. All contributions due
 * for the year reduce the base of the freelance income.
 */
class Equalisation2026(
    private val run: Run2026,
) {
    fun apply(incomes: List<Income>): EqualisationResult {
        if (run.eq("F3", "unsure")) run.warning("selfinsured_unsure", "answer:F3")
        val none = EqualisationResult(incomes, null, emptyList())
        if (!run.eq("F3", "yes")) return none
        val advance = run.amountAnswer("F6")
        val count = monthCount()
        if (advance == null) run.error("answer_missing", "answer:F6")
        if (advance == null || count == null) return none
        val table = months(count, advance)
        val equalisation = compute(table, advance, incomes)
        return EqualisationResult(deduct(incomes, equalisation.contributionsDue), equalisation, steps(equalisation))
    }

    /** The number of months the person paid contributions (F7), or null with an issue when it is missing or not a month count. */
    private fun monthCount(): Int? {
        val raw = run.answer("F7")
        if (raw == null) {
            run.error("answer_missing", "answer:F7")
            return null
        }
        val value =
            raw
                .toString()
                .toBigDecimalOrNull()
                ?.takeIf { it.stripTrailingZeros().scale() <= 0 }
                ?.toInt()
        if (value == null || value !in 1..Month.entries.size) {
            run.error("invalid_amount", "answer:F7")
            return null
        }
        return value
    }

    /** Which months: the detail `selfinsured.months` ("1,2,8"), else the first months of the year with a warning. */
    private fun months(
        count: Int,
        advance: BigDecimal,
    ): List<EqualisationMonth> {
        val listed = run.input.details[MONTHS_DETAIL]?.let { parseMonths(it, count) }
        val numbers = listed ?: Month.entries.take(count).map { it.value }
        if (listed == null && count < Month.entries.size) run.warning("selfinsured_months_assumed", "answer:F7")
        return numbers.map { month ->
            val date = LocalDate.of(run.taxYear, month, 1)
            EqualisationMonth(
                month,
                run.params.number("selfinsured.income.min", date),
                run.params.number("selfinsured.income.max", date),
                advance,
            )
        }
    }

    private fun parseMonths(
        text: String,
        count: Int,
    ): List<Int>? {
        val numbers = text.split(',').map { it.trim().toIntOrNull() }
        val valid = numbers.all { it != null && it in 1..Month.entries.size } && numbers.toSet().size == count && numbers.size == count
        if (!valid) run.error("selfinsured_months_invalid", "detail:$MONTHS_DETAIL")
        return if (valid) numbers.filterNotNull().sorted() else null
    }

    private fun compute(
        table: List<EqualisationMonth>,
        advance: BigDecimal,
        incomes: List<Income>,
    ): Equalisation {
        val activity = incomes.filter { it.category == IncomeCategory.FREELANCE }.sumOf { it.gross - it.statutoryExpenses }
        val employment = incomes.filter { it.category == IncomeCategory.EMPLOYMENT }.sumOf { it.gross }
        val employed = employment.signum() > 0
        if (employed) run.params.text("selfinsured.employment_cap")
        val minimum = table.sumOf { it.minimum }
        val maximum = table.sumOf { it.maximum }
        val lower = if (employed) BigDecimal.ZERO else minimum
        val upper = (maximum - employment).max(BigDecimal.ZERO)
        val (insurable, limit) = limited(activity, lower, upper, employed)
        val pension = contribution(insurable, "selfinsured.rate.pension")
        val health = contribution(insurable, "selfinsured.rate.health")
        val advanceBase = advance * BigDecimal(table.size)
        val paid = contribution(advanceBase, "selfinsured.rate.pension") + contribution(advanceBase, "selfinsured.rate.health")
        val refs = listOf("answer:F3", "answer:F6", "answer:F7") + incomes.filter { it.category in COUNTED }.map { "income:${it.id}" }
        return Equalisation(
            months = table,
            activityIncome = Money.round(activity),
            employmentIncome = Money.round(employment),
            minimumTotal = Money.round(minimum),
            maximumTotal = Money.round(maximum),
            insurableIncome = Money.round(insurable),
            limit = limit,
            pensionDue = pension,
            healthDue = health,
            contributionsDue = pension + health,
            advancePaid = paid,
            balance = Money.round(pension + health - paid),
            refs = refs,
        )
    }

    private fun limited(
        activity: BigDecimal,
        lower: BigDecimal,
        upper: BigDecimal,
        employed: Boolean,
    ): Pair<BigDecimal, InsurableLimit> =
        when {
            activity > upper -> upper to if (employed) InsurableLimit.EMPLOYMENT else InsurableLimit.MAXIMUM
            activity < lower -> lower to InsurableLimit.MINIMUM
            else -> activity to InsurableLimit.NONE
        }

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
        private const val MONTHS_DETAIL = "selfinsured.months"
        private val COUNTED = setOf(IncomeCategory.FREELANCE, IncomeCategory.EMPLOYMENT)
    }
}
