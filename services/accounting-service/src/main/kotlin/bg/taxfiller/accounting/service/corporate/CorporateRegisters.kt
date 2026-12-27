package bg.taxfiller.accounting.service.corporate

import bg.taxfiller.accounting.model.corporate.Asset
import bg.taxfiller.accounting.model.corporate.ClosedYear
import bg.taxfiller.accounting.model.corporate.CorporateInputs
import bg.taxfiller.accounting.model.corporate.OpenDifference
import bg.taxfiller.accounting.model.corporate.TaxLoss
import java.math.BigDecimal

/**
 * The registers a closed year leaves to the next one: losses still to be used, temporary differences still open and the
 * tax plan. Every figure is tax-engine's; here they only change places from the end of a year to the start of the next.
 */
data class CorporateRegisters(
    val losses: List<TaxLoss>,
    val openDifferences: List<OpenDifference>,
    val assets: List<Asset>,
) {
    /** Whether [inputs] opens with these registers; an asset that is not there any more was sold or scrapped. */
    fun openIn(inputs: CorporateInputs): Boolean {
        val here = inputs.assets.associateBy { it.ref }
        return losses == inputs.losses &&
            openDifferences == inputs.openDifferences &&
            assets.all { carried -> here[carried.ref]?.let { it.opening() == carried.opening() } ?: true }
    }

    /** Whether [inputs] opens with these registers and nothing was taken out of them. */
    fun wholeIn(inputs: CorporateInputs): Boolean = openIn(inputs) && inputs.assets.map { it.ref }.containsAll(assets.map { it.ref })

    /** [inputs] opened with these registers. What was entered for this year's use of an asset, and new assets, stay. */
    fun into(inputs: CorporateInputs): CorporateInputs {
        val here = inputs.assets.associateBy { it.ref }
        val carried =
            assets.map { asset -> here[asset.ref]?.copy(taxValue = asset.taxValue, accumulated = asset.accumulated) ?: asset }
        val refs = assets.map { it.ref }.toSet()
        return inputs.copy(losses = losses, openDifferences = openDifferences, assets = carried + inputs.assets.filter { it.ref !in refs })
    }

    private fun Asset.opening() = taxValue to accumulated

    companion object {
        /** The registers at the end of [taxYear], closed as [closed]. */
        fun after(
            taxYear: Int,
            closed: ClosedYear,
        ): CorporateRegisters {
            val year = closed.result.result
            val open = year.differences.filter { it.closing.signum() > 0 }.map { OpenDifference(it.code, it.closing) }
            return CorporateRegisters(losses(taxYear, closed), open, assets(closed))
        }

        private fun losses(
            taxYear: Int,
            closed: ClosedYear,
        ): List<TaxLoss> {
            val year = closed.result.result
            val used = year.losses.associateBy { it.year to it.foreign }
            val before =
                closed.inputs.losses.mapNotNull { loss ->
                    used[loss.year to loss.foreign]
                        ?.takeIf { it.left.signum() > 0 && !it.expired && (it.usableUntil == null || it.usableUntil > taxYear) }
                        ?.let { loss.copy(used = loss.used + it.used) }
                }
            val own = year.summary.taxLoss
            return if (own.signum() > 0) before + TaxLoss(taxYear, own, BigDecimal.ZERO.setScale(own.scale())) else before
        }

        private fun assets(closed: ClosedYear): List<Asset> {
            val after =
                closed.result.result.assets
                    .associateBy { it.ref }
            return closed.inputs.assets.map { asset ->
                val accumulated = after[asset.ref]?.accumulated ?: asset.accumulated
                asset.copy(accumulated = accumulated, accounting = BigDecimal.ZERO.setScale(accumulated.scale()), months = Asset.YEAR)
            }
        }
    }
}
