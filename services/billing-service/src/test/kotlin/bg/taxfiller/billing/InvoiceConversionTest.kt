package bg.taxfiller.billing

import bg.taxfiller.billing.model.FixedRates
import bg.taxfiller.billing.service.InvoiceConversion
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.assertions.withClue
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.math.RoundingMode

/** V50: the fixed rate and the rounding of a document put in the currency of its issue date; pure arithmetic. */
class InvoiceConversionTest {
    private val json = ObjectMapper()
    private val rates = FixedRates(mapOf(1999 to "BGN", 2026 to "EUR"), mapOf("BGN" to BigDecimal("1.95583")))
    private val conversion = InvoiceConversion(rates)

    private fun money(amount: String) = mapOf("amount" to amount, "currency" to "BGN")

    /** A document in leva of [lines] (quantity, unit price, VAT rate), priced as the service prices a draft. */
    private fun leva(vararg lines: Triple<String, String, String>): ObjectNode {
        val priced =
            lines.map { (quantity, price, rate) ->
                val net = (BigDecimal(quantity) * BigDecimal(price)).setScale(2, RoundingMode.HALF_UP)
                val vat = (net * BigDecimal(rate) / BigDecimal(100)).setScale(2, RoundingMode.HALF_UP)
                Line(quantity, price, rate, net, vat)
            }
        val net = priced.sumOf { it.net }
        val vat = priced.sumOf { it.vat }
        val document =
            mapOf(
                "currency" to "BGN",
                "lines" to priced.map { it.data() },
                "net" to money(net.toPlainString()),
                "vat" to money(vat.toPlainString()),
                "total" to money((net + vat).toPlainString()),
            )
        return json.valueToTree(document)
    }

    private class Line(
        val quantity: String,
        val price: String,
        val rate: String,
        val net: BigDecimal,
        val vat: BigDecimal,
    ) {
        fun data() =
            mapOf(
                "quantity" to quantity,
                "unitPrice" to price,
                "vatRate" to rate,
                "net" to net.toPlainString(),
                "vat" to vat.toPlainString(),
                "total" to (net + vat).toPlainString(),
            )
    }

    @Test
    fun `the finding's example is 102,26 and 20,45 euro, with the leva kept as the original`() {
        val euro = conversion.into(leva(Triple("1", "200.00", "20")), "EUR")
        euro["currency"].asText() shouldBe "EUR"
        euro["net"]["amount"].asText() shouldBe "102.26"
        euro["vat"]["amount"].asText() shouldBe "20.45"
        euro["total"]["amount"].asText() shouldBe "122.71"
        euro["total"]["currency"].asText() shouldBe "EUR"
        euro["original"]["currency"].asText() shouldBe "BGN"
        euro["original"]["rate"].asText() shouldBe "1.95583"
        euro["original"]["total"].asText() shouldBe "240.00"
        euro["lines"][0]["original"]["unitPrice"].asText() shouldBe "200.00"
        euro["lines"][0]["original"]["vat"].asText() shouldBe "40.00"
    }

    @Test
    fun `lines and totals agree after the conversion, whatever the quantity`() {
        val euro =
            conversion.into(
                leva(
                    Triple("100", "0.10", "20"),
                    Triple("3", "33.33", "20"),
                    Triple("0.333", "17.77", "0"),
                    Triple("999999.999", "0.01", "20"),
                    Triple("1", "-15.55", "20"),
                    Triple("0", "9.99", "20"),
                ),
                "EUR",
            )
        val lines = euro["lines"].toList()
        lines.forEachIndexed { index, line ->
            withClue("line $index: $line") {
                val net = BigDecimal(line["net"].asText())
                val product = BigDecimal(line["quantity"].asText()) * BigDecimal(line["unitPrice"].asText())
                product.setScale(2, RoundingMode.HALF_UP).compareTo(net) shouldBe 0
                val vat = (net * BigDecimal(line["vatRate"].asText()) / BigDecimal(100)).setScale(2, RoundingMode.HALF_UP)
                BigDecimal(line["vat"].asText()).compareTo(vat) shouldBe 0
                BigDecimal(line["total"].asText()).compareTo(net + vat) shouldBe 0
            }
        }
        listOf("net", "vat", "total").forEach { sum ->
            BigDecimal(euro[sum]["amount"].asText()).compareTo(lines.sumOf { BigDecimal(it[sum].asText()) }) shouldBe 0
        }
        lines[0]["net"].asText() shouldBe "5.11"
        lines[0]["unitPrice"].asText() shouldBe "0.0511"
    }

    @Test
    fun `a document already in the currency is not touched, and money is never converted back`() {
        val document = leva(Triple("1", "10.00", "20"))
        conversion.into(document, "BGN") shouldBe document
        rates.convert(BigDecimal("10.00"), "EUR", "EUR") shouldBe BigDecimal("10.00")
        rates.convert(BigDecimal("10.00"), "EUR", "BGN") shouldBe null
        rates.rate("USD", "EUR") shouldBe null
    }

    @Test
    fun `every former currency of the calendar needs a rate at start-up`() {
        shouldThrow<IllegalArgumentException> { FixedRates(mapOf(1999 to "BGN", 2026 to "EUR"), emptyMap()) }
        shouldThrow<IllegalArgumentException> { FixedRates(mapOf(1999 to "BGN", 2026 to "EUR"), mapOf("BGN" to BigDecimal.ZERO)) }
        FixedRates(mapOf(1999 to "EUR"), emptyMap()).convert(BigDecimal.ONE, "EUR", "EUR") shouldBe BigDecimal.ONE
    }
}
