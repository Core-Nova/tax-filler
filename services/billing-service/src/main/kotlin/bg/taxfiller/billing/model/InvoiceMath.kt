package bg.taxfiller.billing.model

import bg.taxfiller.common.Currency
import java.math.BigDecimal
import java.math.RoundingMode

/** The amounts of one invoice line, in the invoice's currency. */
data class LineAmounts(
    val net: BigDecimal,
    val vat: BigDecimal,
    val total: BigDecimal,
)

/**
 * The arithmetic of an invoice `[verify]` against ЗДДС and the accounting rules: a line's net is quantity x unit price
 * and its VAT is net x rate / 100, each rounded half up to cents on the line; the invoice's totals are the sums of its
 * lines. The currency is the one of the period's year (BGN up to 2025, EUR from 2026; libs/common `Currency`).
 */
object InvoiceMath {
    private val HUNDRED = BigDecimal(100)
    private const val CENTS = 2

    fun line(
        quantity: BigDecimal,
        unitPrice: BigDecimal,
        vatRate: BigDecimal,
    ): LineAmounts {
        val net = quantity.multiply(unitPrice).setScale(CENTS, RoundingMode.HALF_UP)
        val vat = net.multiply(vatRate).divide(HUNDRED).setScale(CENTS, RoundingMode.HALF_UP)
        return LineAmounts(net, vat, net + vat)
    }

    /** The sums of [lines]: zero when there are none. */
    fun total(lines: List<LineAmounts>): LineAmounts =
        lines.fold(LineAmounts(zero(), zero(), zero())) { sum, line ->
            LineAmounts(sum.net + line.net, sum.vat + line.vat, sum.total + line.total)
        }

    /** An amount as the contract writes it: a plain decimal with two places. */
    fun text(amount: BigDecimal): String = amount.setScale(CENTS, RoundingMode.HALF_UP).toPlainString()

    /** The currency of a period `YYYY-MM` (or a date's year). */
    fun currencyOf(year: Int): String = Currency.forTaxYear(year).name

    private fun zero(): BigDecimal = BigDecimal.ZERO.setScale(CENTS)
}
