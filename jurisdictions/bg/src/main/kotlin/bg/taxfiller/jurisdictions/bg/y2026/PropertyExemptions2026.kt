package bg.taxfiller.jurisdictions.bg.y2026

import java.math.BigDecimal

/** One sale of real estate as the exemptions of чл. 13, ал. 1, т. 1 see it: [position] is its place among the entries, from 1. */
internal class HeldProperty(
    val ref: String,
    val position: Int,
    val price: BigDecimal?,
    /** lt3, 3to5 or gt5 (the answer values of P2). */
    val holding: String,
    val home: Boolean,
    val land: Boolean,
) {
    val overFive: Boolean get() = holding == OVER_FIVE

    /** A home held over three and not over five years: only the place for a home can exempt it. */
    val onlyAsHome: Boolean get() = home && holding == OVER_THREE

    companion object {
        const val OVER_FIVE = "gt5"
        const val OVER_THREE = "3to5"
    }
}

/**
 * Which sales of the year are exempt under чл. 13, ал. 1, т. 1: one home held over three years (б. "а") and, besides it, up
 * to two properties held over five years (б. "б"), agricultural and forest land without limit. A home held over five years
 * takes one of the other places when a home held for less needs the place for a home (L3-02). Among sales that meet the
 * same condition the act names no order: the entries are taken in their order, and [contested] tells which were left out.
 */
internal class PropertyExemptions2026(
    private val homePlaces: Int,
    private val otherPlaces: Int,
) {
    /** The exemption code by the sale's ref; a taxed sale has none. */
    fun allocate(sales: List<HeldProperty>): Map<String, String> {
        val (land, rest) = sales.partition { it.overFive && it.land }
        // a home that can only be exempt as a home goes first; one held over five years has another place too
        val homes = rest.filter { it.onlyAsHome } + rest.filter { it.home && it.overFive }
        val asHome = homes.take(homePlaces)
        val asOther = (rest - asHome.toSet()).filter { it.overFive }.take(otherPlaces)
        return land.associate { it.ref to LAND } + asHome.associate { it.ref to HOME } + asOther.associate { it.ref to OTHER }
    }

    /** The taxed sales that meet a condition whose places other sales took, and those other sales; both empty when none. */
    fun contested(
        sales: List<HeldProperty>,
        exempt: Map<String, String>,
    ): Pair<List<HeldProperty>, List<HeldProperty>> {
        val left = sales.filter { it.ref !in exempt && (it.onlyAsHome || it.overFive) }
        val taxed = left.filter { sale -> exempt.values.any { rivals(sale, it) } }
        val taking = sales.filter { sale -> exempt[sale.ref]?.let { code -> taxed.any { rivals(it, code) } } ?: false }
        return taking to taxed
    }

    /** Whether [sale] could have had the place that the exemption [code] uses. */
    private fun rivals(
        sale: HeldProperty,
        code: String,
    ): Boolean = (code == HOME && sale.home) || (code == OTHER && sale.overFive)

    companion object {
        const val LAND = "land_over_5y"
        const val HOME = "home_over_3y"
        const val OTHER = "property_over_5y"
    }
}
