package bg.taxfiller.engine.vat

import bg.taxfiller.engine.model.VatOpenCredit
import bg.taxfiller.engine.model.VatOutcome
import bg.taxfiller.engine.model.VatResult
import bg.taxfiller.engine.model.VatReturnInput
import bg.taxfiller.engine.model.VatReturnOptions
import bg.taxfiller.engine.vat.VatFixtures.amounts
import bg.taxfiller.engine.vat.VatFixtures.purchase
import bg.taxfiller.engine.vat.VatFixtures.sale
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.time.YearMonth

/** ЗДДС чл. 92, ал. 1: a credit is deducted in the next two returns, and what is left is asked back with the second one. */
class VatCreditsTest {
    /** A month of 2026 that comes to [charged] VAT to pay, or to recover when it is negative. */
    private fun month(
        number: Int,
        charged: String,
        credits: List<VatOpenCredit> = emptyList(),
        entered: Map<String, String> = emptyMap(),
    ): VatReturnInput {
        val vat = charged.toBigDecimal()
        val base = vat.abs().multiply(5.toBigDecimal()).toPlainString()
        val day = LocalDate.of(2026, number, 10)
        val sales = if (vat.signum() > 0) listOf(sale(1, "11" to base, "12" to charged).copy(documentDate = day)) else emptyList()
        val bought = purchase(1, "10" to base, "11" to vat.abs().toPlainString()).copy(documentDate = day)
        return VatReturnInput(
            period = "2026-%02d".format(number),
            asOf = YearMonth.of(2026, number).atEndOfMonth(),
            registrant = VatFixtures.registrant,
            sales = sales,
            purchases = if (vat.signum() < 0) listOf(bought) else emptyList(),
            options = VatReturnOptions(openCredits = credits, enteredCells = amounts(*entered.toList().toTypedArray())),
        )
    }

    private fun result(input: VatReturnInput): VatResult = VatFixtures.compute(input).result

    private fun open(result: VatResult): List<String> = result.openCredits.map { "${it.period} ${it.amount}" }

    private fun credit(
        period: String,
        amount: String,
    ) = VatOpenCredit(period, amount.toBigDecimal())

    @Test
    fun `what is left after two months goes to cell 80 and not to the next month`() {
        val january = result(month(1, "-1000.00"))
        open(january) shouldBe listOf("2026-01 1000.00")
        val february = result(month(2, "200.00", january.openCredits))
        "${february.coveredByCredit} ${february.payable} ${february.refundRequested}" shouldBe "200.00 0.00 0.00"
        open(february) shouldBe listOf("2026-01 800.00")

        val input = month(3, "100.00", february.openCredits)
        val march = VatFixtures.compute(input)
        listOf("70", "71", "80").map { "${march.cell(it)}" } shouldBe listOf("100.00", "0.00", "700.00")
        march.result.outcome shouldBe VatOutcome.TO_REFUND
        "${march.result.carriedAfter}" shouldBe "0.00"
        march.result.openCredits.shouldBeEmpty()
        march.findings.map { "${it.code} ${it.cell}" } shouldBe listOf("refund.last_month 80")

        val april = result(month(4, "900.00", march.result.openCredits))
        "${april.coveredByCredit} ${april.payable}" shouldBe "0.00 900.00"
    }

    @Test
    fun `a new credit of the two months is asked back with what is left, and an accountant confirms it`() {
        val february = result(month(2, "-300.00", listOf(credit("2026-01", "1000.00"))))
        open(february) shouldBe listOf("2026-01 1000.00", "2026-02 300.00")
        val march = VatFixtures.compute(month(3, "-50.00", february.openCredits))
        "${march.cell("80")} ${march.result.carriedAfter}" shouldBe "1350.00 0.00"
        march.findings.map { it.code } shouldBe listOf("refund.last_month", "refund.added_credit")
    }

    @Test
    fun `when the first credit is used up a later one has its own two months`() {
        val credits = listOf(credit("2026-01", "100.00"), credit("2026-02", "300.00"))
        val march = VatFixtures.compute(month(3, "150.00", credits))
        "${march.cell("70")} ${march.cell("80")}" shouldBe "150.00 0.00"
        open(march.result) shouldBe listOf("2026-02 250.00")
        march.findings.shouldBeEmpty()
        val april = VatFixtures.compute(month(4, "50.00", march.result.openCredits))
        "${april.cell("70")} ${april.cell("80")}" shouldBe "50.00 200.00"
    }

    @Test
    fun `an older credit is not deducted, and entering it in cell 70 blocks the return`() {
        val old = listOf(credit("2026-01", "700.00"))
        val april = VatFixtures.compute(month(4, "900.00", old))
        "${april.cell("70")} ${april.cell("71")} ${april.result.carriedAfter}" shouldBe "0.00 900.00 700.00"
        april.findings.map { it.code } shouldBe listOf("refund.credit_expired")
        val forced = VatFixtures.compute(month(4, "900.00", old, mapOf("70" to "700.00")))
        forced.findings.map { it.code } shouldBe listOf("return.totals", "refund.credit_expired")
        forced.blocked shouldBe true
    }

    @Test
    fun `what a person asks back in another cell is not proposed again`() {
        val march = VatFixtures.compute(month(3, "100.00", listOf(credit("2026-01", "800.00")), mapOf("81" to "700.00")))
        "${march.cell("80")} ${march.result.refundRequested} ${march.result.carriedAfter}" shouldBe "0.00 700.00 0.00"
    }
}
