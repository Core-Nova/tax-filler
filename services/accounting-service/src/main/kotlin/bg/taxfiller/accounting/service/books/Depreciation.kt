package bg.taxfiller.accounting.service.books

import bg.taxfiller.accounting.model.books.AccountingPlan
import bg.taxfiller.accounting.model.books.AssetTaxRules
import bg.taxfiller.accounting.model.books.FixedAsset
import bg.taxfiller.accounting.model.books.PlanYear
import bg.taxfiller.accounting.model.books.TaxPlan
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.YearMonth
import java.time.temporal.ChronoUnit

/**
 * The two plans of an asset. Both are computed as sums up to a month and never month by month, so rounding never adds up:
 * the last month brings the plan exactly to its end. The month of a disposal is the last one with accounting depreciation.
 */
object Depreciation {
    private const val YEAR_MONTHS = 12
    private const val PLACES = 2
    private val PERCENT_YEAR = BigDecimal(YEAR_MONTHS * 100)

    /** What the accounting plan has depreciated at the end of [month]. */
    fun accounting(
        asset: FixedAsset,
        month: YearMonth,
    ): BigDecimal {
        val plan = asset.accounting ?: return money(BigDecimal.ZERO)
        val until = asset.disposal?.on?.let { minOf(month, YearMonth.from(it)) } ?: month
        return upTo(plan, asset.cost, monthsIn(plan.from, until).coerceAtMost(plan.months))
    }

    private fun upTo(
        plan: AccountingPlan,
        cost: BigDecimal,
        months: Int,
    ): BigDecimal = ((cost - plan.residual) * BigDecimal(months)).divide(BigDecimal(plan.months), PLACES, RoundingMode.HALF_UP)

    fun monthly(asset: FixedAsset): BigDecimal = asset.accounting?.let { upTo(it, asset.cost, 1) } ?: money(BigDecimal.ZERO)

    /** Every year of the accounting plan. */
    fun accountingYears(asset: FixedAsset): List<PlanYear> {
        val plan = asset.accounting ?: return emptyList()
        val planned = plan.from.plusMonths(plan.months - 1L)
        val last = asset.disposal?.on?.let { minOf(planned, YearMonth.from(it)) } ?: planned
        return (plan.from.year..last.year).map { year ->
            val end = minOf(YearMonth.of(year, YEAR_MONTHS), last)
            val before = accounting(asset, YearMonth.of(year - 1, YEAR_MONTHS))
            val after = accounting(asset, end)
            PlanYear(year, monthsIn(maxOf(plan.from, YearMonth.of(year, 1)), end), after - before, after, asset.cost - after)
        }
    }

    /**
     * Every year of the tax plan up to [last]: value by rate, for the months of the year, down to nothing. No month after the
     * one of a disposal counts. A rate above the pack's cap is marked, never changed.
     */
    fun taxYears(
        asset: FixedAsset,
        last: Int,
        rules: AssetTaxRules,
    ): List<PlanYear> {
        val plan = asset.tax ?: return emptyList()
        val end = asset.disposal?.on?.let(YearMonth::from) ?: YearMonth.of(last, YEAR_MONTHS)
        val years = mutableListOf<PlanYear>()
        var done = plan.before
        var year = plan.from.year
        while (year <= minOf(last, end.year) && done < plan.value) {
            val months = monthsIn(maxOf(plan.from, YearMonth.of(year, 1)), minOf(end, YearMonth.of(year, YEAR_MONTHS)))
            val amount = yearly(plan, months).min(plan.value - done)
            done += amount
            val cap = rules.capOf(year, plan.category)
            val above = cap != null && plan.yearlyRate > cap.highest(asset.acquiredOn)
            years += PlanYear(year, months, amount, done, plan.value - done, above)
            year++
        }
        return years
    }

    private fun yearly(
        plan: TaxPlan,
        months: Int,
    ): BigDecimal = (plan.value * plan.yearlyRate * BigDecimal(months)).divide(PERCENT_YEAR, PLACES, RoundingMode.HALF_UP)

    /** How many months lie from [from] to [to], both counted; none when [to] is before. */
    private fun monthsIn(
        from: YearMonth,
        to: YearMonth,
    ): Int = (ChronoUnit.MONTHS.between(from, to) + 1).coerceAtLeast(0).toInt()

    private fun money(value: BigDecimal) = value.setScale(PLACES, RoundingMode.UNNECESSARY)
}
