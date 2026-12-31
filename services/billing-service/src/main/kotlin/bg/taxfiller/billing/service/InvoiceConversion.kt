package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.FixedRates
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.InvoiceMath
import bg.taxfiller.billing.model.LineAmounts
import bg.taxfiller.billing.model.ValidationFailedException
import com.fasterxml.jackson.databind.node.ObjectNode
import java.math.BigDecimal
import java.math.RoundingMode

/**
 * Turns the figures of a document about to be issued into the currency of its issue date at the fixed rate, and keeps
 * the figures it had in `original` (on the document with the currency and the rate, and on each line).
 *
 * Rounding: a line's net is converted half up to cents, its VAT is the line's rate of that net, half up to cents, its
 * total is their sum, and the document's sums are the sums of its lines, so lines and totals always agree. The unit
 * price keeps as few decimals (at least two) as still give the line's net when multiplied by the quantity.
 */
class InvoiceConversion(
    private val rates: FixedRates,
) {
    /** [data] in [target]; the same object when it is in that currency already. */
    fun into(
        data: ObjectNode,
        target: String,
    ): ObjectNode {
        val from = data.path(InvoiceKind.CURRENCY).asText()
        if (from == target) return data
        val rate = rates.rate(from, target) ?: throw ValidationFailedException(InvoiceKind.CURRENCY, "wrong_currency")
        val converted = data.deepCopy()
        val original = converted.putObject(InvoiceKind.ORIGINAL).put(InvoiceKind.CURRENCY, from).put(RATE, rate.toPlainString())
        SUMS.forEach { original.put(it, InvoiceMath.text(amountIn(data, it))) }
        converted.put(InvoiceKind.CURRENCY, target)
        val lines = converted.path(InvoiceKind.LINES).filterIsInstance<ObjectNode>().map { line(it, rate) }
        val sums = InvoiceMath.total(lines)
        converted.putMoney(InvoiceKind.NET, sums.net)
        converted.putMoney(InvoiceKind.VAT, sums.vat)
        converted.putMoney(InvoiceKind.TOTAL, sums.total)
        return converted
    }

    private fun line(
        line: ObjectNode,
        rate: BigDecimal,
    ): LineAmounts {
        val before = LINE_FIGURES.associateWith { line.path(it).asText() }
        val net = FixedRates.atRate(decimalIn(line, InvoiceLines.NET), rate)
        val vat = InvoiceMath.vatOf(net, decimalIn(line, InvoiceLines.VAT_RATE))
        val price = FixedRates.atRate(decimalIn(line, InvoiceLines.UNIT_PRICE), rate)
        line.put(InvoiceLines.UNIT_PRICE, unitPrice(decimalIn(line, InvoiceLines.QUANTITY), price, net).toPlainString())
        line.put(InvoiceLines.NET, InvoiceMath.text(net))
        line.put(InvoiceLines.VAT, InvoiceMath.text(vat))
        line.put(InvoiceLines.TOTAL, InvoiceMath.text(net + vat))
        val original = line.putObject(InvoiceKind.ORIGINAL)
        before.forEach { (field, value) -> original.put(field, value) }
        return LineAmounts(net, vat, net + vat)
    }

    /** [converted] when [quantity] times it is [net], else [net] / [quantity] with the fewest decimals for which that holds. */
    private fun unitPrice(
        quantity: BigDecimal,
        converted: BigDecimal,
        net: BigDecimal,
    ): BigDecimal {
        if (quantity.signum() == 0) return converted
        val candidates =
            sequenceOf(converted) + (CENTS..MAX_DECIMALS).asSequence().map { net.divide(quantity, it, RoundingMode.HALF_UP) }
        return candidates.first {
            quantity.multiply(it).setScale(CENTS, RoundingMode.HALF_UP).compareTo(net) == 0 ||
                it.scale() == MAX_DECIMALS
        }
    }

    private companion object {
        const val RATE = "rate"
        const val CENTS = 2

        /** A quantity has at most six digits before the point, so ten decimals always give the net back. */
        const val MAX_DECIMALS = 10
        val SUMS = listOf(InvoiceKind.NET, InvoiceKind.VAT, InvoiceKind.TOTAL)
        val LINE_FIGURES = listOf(InvoiceLines.UNIT_PRICE, InvoiceLines.NET, InvoiceLines.VAT, InvoiceLines.TOTAL)
    }
}
