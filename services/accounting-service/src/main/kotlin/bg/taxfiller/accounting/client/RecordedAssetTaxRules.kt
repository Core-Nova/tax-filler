package bg.taxfiller.accounting.client

import bg.taxfiller.accounting.model.books.AssetTaxCap
import bg.taxfiller.accounting.model.books.AssetTaxRules

/**
 * Stands in for tax-engine until its rule pack serves the tax depreciation categories: it knows no highest rate, so the
 * rate a person entered is used and every plan says that nobody compared it.
 */
class RecordedAssetTaxRules : AssetTaxRules {
    override fun capOf(
        year: Int,
        category: String,
    ): AssetTaxCap? = null
}
