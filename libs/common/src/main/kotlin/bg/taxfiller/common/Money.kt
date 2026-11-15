package bg.taxfiller.common

import java.math.BigDecimal
import java.math.RoundingMode

enum class Currency {
    BGN,
    EUR,
    ;

    companion object {
        /** Bulgaria adopted the euro on 1 January 2026: tax years up to 2025 are declared in leva. */
        fun forTaxYear(year: Int): Currency = if (year <= 2025) BGN else EUR
    }
}

/**
 * An exact amount in one currency. Never rounds on its own: rounding happens only where a
 * form instruction says so, through [rounded]. Amounts in different currencies cannot be combined.
 */
data class Money(
    val amount: BigDecimal,
    val currency: Currency,
) : Comparable<Money> {
    operator fun plus(other: Money): Money = Money(amount + requireSame(other).amount, currency)

    operator fun minus(other: Money): Money = Money(amount - requireSame(other).amount, currency)

    operator fun times(factor: BigDecimal): Money = Money(amount.multiply(factor), currency)

    operator fun unaryMinus(): Money = Money(amount.negate(), currency)

    /** [percent] of this amount, e.g. `percent(BigDecimal("10"))` for ten percent. */
    fun percent(percent: BigDecimal): Money = Money(amount.multiply(percent).divide(HUNDRED), currency)

    fun rounded(mode: RoundingMode = RoundingMode.HALF_UP): Money = Money(amount.setScale(2, mode), currency)

    fun isNegative(): Boolean = amount.signum() < 0

    fun isZero(): Boolean = amount.signum() == 0

    /** Never below zero: used where the law says a base or a tax cannot be negative. */
    fun floorAtZero(): Money = if (isNegative()) zero(currency) else this

    fun min(other: Money): Money = if (this <= requireSame(other)) this else other

    /** Fixed conversion at the official rate; the only conversion the product performs by itself. */
    fun toCurrency(target: Currency): Money =
        when {
            target == currency -> this
            target == Currency.EUR -> Money(amount.divide(EUR_TO_BGN, 10, RoundingMode.HALF_UP), Currency.EUR)
            else -> Money(amount.multiply(EUR_TO_BGN), Currency.BGN)
        }

    override fun compareTo(other: Money): Int = amount.compareTo(requireSame(other).amount)

    /** Equality by value: 1.50 equals 1.5 in the same currency. */
    override fun equals(other: Any?): Boolean = other is Money && currency == other.currency && amount.compareTo(other.amount) == 0

    override fun hashCode(): Int = 31 * currency.hashCode() + amount.stripTrailingZeros().hashCode()

    override fun toString(): String = "${amount.toPlainString()} $currency"

    private fun requireSame(other: Money): Money {
        require(other.currency == currency) { "cannot combine $currency with ${other.currency}" }
        return other
    }

    companion object {
        val EUR_TO_BGN: BigDecimal = BigDecimal("1.95583")
        private val HUNDRED = BigDecimal(100)

        fun zero(currency: Currency): Money = Money(BigDecimal.ZERO, currency)

        fun of(
            amount: String,
            currency: Currency,
        ): Money = Money(BigDecimal(amount), currency)

        fun forTaxYear(
            amount: String,
            taxYear: Int,
        ): Money = Money(BigDecimal(amount), Currency.forTaxYear(taxYear))
    }
}
