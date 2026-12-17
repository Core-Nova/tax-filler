package bg.taxfiller.jurisdictions.bg

import java.math.BigDecimal
import java.math.MathContext
import java.math.RoundingMode

/**
 * The only place that knows how many places a form amount has and how it rounds. Calculators call
 * [round] where a value becomes a form row, so no scale literal appears in rule code.
 */
object Money {
    /** Places of a form amount. */
    const val SCALE = 2

    private val HUNDRED = BigDecimal(100)

    fun round(value: BigDecimal): BigDecimal = value.setScale(SCALE, RoundingMode.HALF_UP)

    /**
     * Cuts [value] down to whole units, toward zero, never half-up: 1000.31 and 1000.95 both become 1000
     * ("закръглява към всеки пълен лев", form 2001 Part IV rows 11 and 12). The result keeps [SCALE] places
     * so it travels like every other form amount.
     */
    fun wholeDown(value: BigDecimal): BigDecimal = value.setScale(0, RoundingMode.DOWN).setScale(SCALE)

    /** [percent] of [base], full scale (not rounded). */
    fun percentOf(
        base: BigDecimal,
        percent: BigDecimal,
    ): BigDecimal = base.multiply(percent).divide(HUNDRED)

    /** [amount] times [part] over [whole], at 34 significant digits (decimal128). */
    fun ratio(
        amount: BigDecimal,
        part: BigDecimal,
        whole: BigDecimal,
    ): BigDecimal = amount.multiply(part).divide(whole, MathContext.DECIMAL128)

    fun min(
        a: BigDecimal,
        b: BigDecimal,
    ): BigDecimal = if (a <= b) a else b

    fun zero(): BigDecimal = round(BigDecimal.ZERO)
}
