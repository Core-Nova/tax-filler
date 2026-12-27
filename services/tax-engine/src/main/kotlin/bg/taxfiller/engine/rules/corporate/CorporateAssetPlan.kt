package bg.taxfiller.engine.rules.corporate

import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.CorporateAsset
import bg.taxfiller.engine.model.CorporateAssetYear
import bg.taxfiller.engine.model.CorporateDepreciation
import bg.taxfiller.engine.model.CorporateDirection
import bg.taxfiller.engine.model.RuleFinding
import java.math.BigDecimal
import java.math.MathContext

/** The assets after the year, and the two adjustments their depreciation makes. */
data class CorporateAssetPlanResult(
    val assets: List<CorporateAssetYear>,
    val part: CorporatePart,
)

/** Tax depreciation (TX13): value times rate times months, never above the highest rate of the category nor below zero left. */
class CorporateAssetPlan(
    private val pack: CorporatePack,
    private val paper: CorporatePaper,
) {
    private val def = requireNotNull(pack.adjustment(CorporateComputedAdjustments.DEPRECIATION))

    fun compute(input: CorporateDepreciation): CorporateAssetPlanResult {
        val years = input.assets.map(::year)
        val tax = years.fold(Amounts.NONE) { sum, a -> sum + a.depreciation }
        val lines =
            listOf(
                paper.adjustment(def, CorporateDirection.INCREASE, CorporateFigure(input.accounting, entered = true)),
                paper.adjustment(def, CorporateDirection.DECREASE, CorporateFigure(tax)),
            ).filter { it.amount.signum() > 0 }
        val unplanned =
            pack.book.finding(CorporateRules.DEPRECIATION_NO_ASSETS, field = "depreciation").takeIf {
                input.accounting.signum() > 0 && input.assets.isEmpty()
            }
        val findings = input.assets.flatMap(::findings) + listOfNotNull(unplanned)
        return CorporateAssetPlanResult(years, CorporatePart(lines, findings, setOf(CorporateTopics.DEPRECIATION)))
    }

    private fun year(asset: CorporateAsset): CorporateAssetYear {
        val highest = highest(asset)
        val percent = (asset.percent ?: highest).min(highest)
        val free = (asset.taxValue - asset.accumulated).max(Amounts.NONE)
        val full = asset.taxValue.multiply(percent).multiply(BigDecimal(asset.months))
        val amount = Amounts.round(full.divide(YEAR_OF_PERCENT, MathContext.DECIMAL64)).min(free)
        return CorporateAssetYear(
            ref = asset.ref,
            category = asset.category,
            taxValue = asset.taxValue,
            highestPercent = Amounts.percentText(Amounts.round(highest)),
            percent = Amounts.percentText(Amounts.round(percent)),
            months = asset.months,
            depreciation = amount,
            accumulated = asset.accumulated + amount,
            left = free - amount,
        )
    }

    /** The highest rate; 0 for an asset with a limited period of use whose years are not given. */
    private fun highest(asset: CorporateAsset): BigDecimal {
        val category = requireNotNull(pack.category(asset.category))
        val option = option(asset)
        return when {
            option != null && proven(asset, option) -> option.percent
            category.percent != null -> category.percent
            asset.limitedYears == null -> BigDecimal.ZERO
            else -> HUNDRED.divide(BigDecimal(maxOf(asset.limitedYears, category.minYears ?: 1)), MathContext.DECIMAL64)
        }
    }

    private fun option(asset: CorporateAsset): CorporateAssetOption? =
        asset.option?.let { name -> pack.category(asset.category)?.options?.firstOrNull { it.option == name } }

    /** An option for assets acquired from a date on needs the date. */
    private fun proven(
        asset: CorporateAsset,
        option: CorporateAssetOption,
    ): Boolean = option.acquiredFrom == null || asset.acquiredOn?.let { it >= option.acquiredFrom } == true

    private fun findings(asset: CorporateAsset): List<RuleFinding> {
        val category = requireNotNull(pack.category(asset.category))
        val yearsMissing = category.percent == null && asset.limitedYears == null
        val option = option(asset)
        val codes =
            listOf(
                CorporateRules.ASSET_YEARS_MISSING to yearsMissing,
                CorporateRules.ASSET_RATE_ABOVE_CAP to (!yearsMissing && asset.percent != null && asset.percent > highest(asset)),
                CorporateRules.ASSET_OPTION_UNPROVEN to (option != null && !proven(asset, option)),
                CorporateRules.ASSET_OVERDRAWN to (asset.accumulated > asset.taxValue),
                CorporateRules.ASSET_BELOW_THRESHOLD to (asset.taxValue < pack.parts.assets.threshold),
            )
        return codes.filter { it.second }.map { pack.book.finding(it.first, asset.ref) }
    }

    private companion object {
        val HUNDRED = BigDecimal(100)

        /** 100 for the percentage times 12 months. */
        val YEAR_OF_PERCENT = BigDecimal(1200)
    }
}
