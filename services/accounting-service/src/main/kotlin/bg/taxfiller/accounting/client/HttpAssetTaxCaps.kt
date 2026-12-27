package bg.taxfiller.accounting.client

import bg.taxfiller.accounting.model.EngineRefusedException
import bg.taxfiller.accounting.model.EngineUnavailableException
import bg.taxfiller.accounting.model.books.AssetTaxCap
import bg.taxfiller.accounting.model.books.AssetTaxCaps
import bg.taxfiller.accounting.model.books.AssetTaxRules
import bg.taxfiller.accounting.model.books.ConditionalRate
import bg.taxfiller.contracts.taxengine.CorporateAssetCategoryView
import bg.taxfiller.contracts.taxengine.CorporateLayout
import bg.taxfiller.contracts.taxengine.GetCorporateLayoutApi
import java.math.BigDecimal
import java.math.RoundingMode

/**
 * The asset categories of tax-engine's company tax rules (`/v1/{country}/{year}/corporate/layout`, call map
 * `accounting-asset-rates`). Years are asked from the last one back. A comparison is a help and never stops a plan: when
 * tax-engine does not answer, nothing more is asked, and a year without company tax rules is left out; the second such
 * year ends the walk, since the packs begin somewhere.
 */
class HttpAssetTaxCaps(
    private val layout: GetCorporateLayoutApi,
    private val calls: EngineCalls,
    private val country: String,
) : AssetTaxCaps {
    override fun of(years: IntRange): AssetTaxRules {
        val known = mutableMapOf<Int, Map<String, AssetTaxCap>>()
        var without = 0
        for (year in years.reversed()) {
            try {
                known[year] = calls.call("corporate_layout") { token -> caps(layout.getCorporateLayout(country, year, token)) }
            } catch (_: EngineRefusedException) {
                if (++without == YEARS_WITHOUT_RULES) break
            } catch (_: EngineUnavailableException) {
                break
            }
        }
        return AssetTaxRules { year, category -> known[year]?.get(category) }
    }

    private fun caps(answer: CorporateLayout): Map<String, AssetTaxCap> =
        answer.assetCategories.associate { it.code to cap(it, answer.basis.packVersion) }

    /** A category without a rate of its own is spread over the years an asset may be used: its highest rate has a condition too. */
    private fun cap(
        category: CorporateAssetCategoryView,
        packVersion: String,
    ): AssetTaxCap {
        val byYears = category.minYears?.let { ConditionalRate(HUNDRED.divide(BigDecimal(it), PLACES, RoundingMode.HALF_UP)) }
        val options = category.options.map { ConditionalRate(BigDecimal(it.percent), it.acquiredFrom) }
        return AssetTaxCap(category.percent?.let(::BigDecimal) ?: BigDecimal.ZERO, packVersion, options + listOfNotNull(byYears))
    }

    private companion object {
        const val PLACES = 2
        const val YEARS_WITHOUT_RULES = 2
        val HUNDRED = BigDecimal(100)
    }
}
