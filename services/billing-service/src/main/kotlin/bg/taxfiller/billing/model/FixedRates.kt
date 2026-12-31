package bg.taxfiller.billing.model

import java.math.BigDecimal
import java.math.RoundingMode

/**
 * The fixed rate at which a former currency became the one after it in the calendar ([since], CY06): [units] says how
 * many units of the former currency are one unit of its successor. Both come from configuration, so no code names a
 * currency, a year or a rate. Only from a former currency to the next one: money is never converted back.
 */
class FixedRates(
    since: Map<Int, String>,
    private val units: Map<String, BigDecimal>,
) {
    private val order =
        since
            .toSortedMap()
            .values
            .distinct()

    init {
        val without = order.dropLast(1).filterNot { (units[it] ?: BigDecimal.ZERO).signum() > 0 }
        require(without.isEmpty()) { "no fixed rate configured for the former currencies $without" }
    }

    /** The rate from [from] to [to], or null when [to] is not the currency right after [from]. */
    fun rate(
        from: String,
        to: String,
    ): BigDecimal? {
        val at = order.indexOf(from)
        return if (at >= 0 && order.getOrNull(at + 1) == to) units[from] else null
    }

    /** [amount] of [from] in [to], half up to cents (unchanged in the same currency); null when there is no rate. */
    fun convert(
        amount: BigDecimal,
        from: String,
        to: String,
    ): BigDecimal? = if (from == to) amount else rate(from, to)?.let { atRate(amount, it) }

    companion object {
        private const val CENTS = 2

        /** [amount] divided by [rate], half up to cents. */
        fun atRate(
            amount: BigDecimal,
            rate: BigDecimal,
        ): BigDecimal = amount.divide(rate, CENTS, RoundingMode.HALF_UP)
    }
}
