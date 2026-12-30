package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdictions.bg.model.Severity
import bg.taxfiller.jurisdictions.bg.y2026.Cases.answers
import bg.taxfiller.jurisdictions.bg.y2026.Cases.codes
import bg.taxfiller.jurisdictions.bg.y2026.Cases.compute
import bg.taxfiller.jurisdictions.bg.y2026.Cases.employee
import bg.taxfiller.jurisdictions.bg.y2026.Cases.employer
import bg.taxfiller.jurisdictions.bg.y2026.Cases.input
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.collections.shouldNotBeEmpty
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test

private fun rentAnswers(
    gross: String,
    vararg extra: Pair<String, Any?>,
) = answers(listOf("rent"), "R1" to "1", "R2" to "individual", "R3" to gross, "R4" to "none", "R5" to "no", *extra)

class TaxStepsTest {
    @Test
    fun `tax is 10 percent of the base, rounded half up`() {
        // 18000.00 - 3067.75 = 14932.25; 10% = 1493.225 -> 1493.23
        val c = compute(employee("18000.00", "1800.00", mapOf("S3" to "yes", "L1" to "no", "L2" to "no"), mapOf("children.count" to "1")))
        c.tax.rate shouldBe "10"
        c.tax.due.toPlainString() shouldBe "1493.23"
    }

    @Test
    fun `a negative result is a refund and a positive one is to pay`() {
        compute(employee("18000.00", "1800.00", mapOf("L3" to "yes"))).tax.result.signum() shouldBe -1
        compute(employee("18000.00", "1000.00")).tax.result.toPlainString() shouldBe "800.00"
        compute(employee("18000.00", "1800.00")).tax.result.toPlainString() shouldBe "0.00"
    }

    @Test
    fun `result is due minus credits minus tax withheld minus advance tax`() {
        val c = compute(input(rentAnswers("6000.00", "R4" to "all", "R4A" to "405.00", "L8" to "yes")))
        // due 540.00, credit 1% = 5.40, advance 405.00
        c.tax.due.toPlainString() shouldBe "540.00"
        c.tax.credits.toPlainString() shouldBe "5.40"
        c.tax.advancePaid.toPlainString() shouldBe "405.00"
        // row 7 is before the person's own advance tax (row 8)
        c.tax.afterDeductions.toPlainString() shouldBe "534.60"
        c.tax.result.toPlainString() shouldBe "129.60"
    }

    @Test
    fun `the cashless credit is capped`() {
        val c = compute(input(rentAnswers("400000.00", "L8" to "yes")))
        c.tax.credits.toPlainString() shouldBe "255.65"
        // both confirmed for 2026 (NRA handbook 2026, fiche II.II.9; L3-18)
        c.verify.filter { it.startsWith("credit.cashless") }.shouldBeEmpty()
    }

    @Test
    fun `the cashless credit cannot go below nothing and is left out when unsure`() {
        compute(input(rentAnswers("6000.00", "L8" to "unsure"))).also {
            it.tax.credits.toPlainString() shouldBe "0.00"
            it.codes() shouldContain "relief_answer_unsure"
        }
        compute(input(rentAnswers("0.00", "L8" to "yes"))).tax.credits.toPlainString() shouldBe "0.00"
    }

    @Test
    fun `the discount is a share of what is to pay, for income without withholding`() {
        val c = compute(input(rentAnswers("6000.00")))
        // due 540.00, nothing withheld, 5% = 27.00
        c.tax.discount.eligible shouldBe true
        c.tax.discount.amount
            .toPlainString() shouldBe "27.00"
        // both confirmed for 2026 (чл. 53, ал. 6; L3-18), and the condition stands beside the amount (L3-13)
        c.verify.filter { it.startsWith("discount") }.shouldBeEmpty()
        val label =
            c.steps
                .single { it.id == "discount" }
                .label.bg
        label shouldContain "по електронен път"
        label shouldContain "до 31 март"
    }

    @Test
    fun `the discount is capped`() {
        val c = compute(input(rentAnswers("400000.00")))
        c.tax.discount.amount
            .toPlainString() shouldBe "255.65"
    }

    @Test
    fun `the discount is a share of the whole tax to pay, withheld income included`() {
        val items = listOf(employer("e1", "10000.00", "500.00"))
        val a =
            answers(
                listOf("employed", "rent"),
                "E1" to "1",
                "R1" to "1",
                "R2" to "individual",
                "R3" to "10000.00",
                "R4" to "none",
                "R5" to "no",
            )
        val c = compute(input(a, items))
        // base 10000 + 9000, due 1900.00, withheld 500.00 -> to pay 1400.00; 5% of all of it = 70.00; row 11 = 1330.00
        c.tax.result.toPlainString() shouldBe "1400.00"
        c.tax.discount.amount
            .toPlainString() shouldBe "70.00"
        c.tax.discount.toPayAfter
            .toPlainString() shouldBe "1330.00"
    }

    @Test
    fun `the amount to pay after the discount is the result when no discount is given`() {
        compute(employee("18000.00", "1000.00")).tax.discount.also {
            it.eligible shouldBe true
            it.amount.toPlainString() shouldBe "40.00"
            it.toPayAfter.toPlainString() shouldBe "760.00"
        }
        compute(input(rentAnswers("6000.00", "S4" to "yes"))).tax.discount.also {
            it.eligible shouldBe false
            it.toPayAfter.toPlainString() shouldBe "540.00"
        }
        compute(employee("18000.00", "2500.00"))
            .tax.discount.toPayAfter
            .toPlainString() shouldBe "0.00"
        // rent 400000.00 less 10% = 360000.00, tax 36000.00, 5% capped at 255.65: 36000.00 - 255.65
        compute(input(rentAnswers("400000.00")))
            .tax.discount.toPayAfter
            .toPlainString() shouldBe "35744.35"
    }

    @Test
    fun `public debts block the cashless credit and say so`() {
        val c = compute(input(rentAnswers("6000.00", "L8" to "yes", "S4" to "yes")))
        c.tax.credits.toPlainString() shouldBe "0.00"
        c.codes() shouldContain "relief_blocked_public_debts"
        c.steps.map { it.id } shouldNotContain "credit.cashless"
        val unsure = compute(input(rentAnswers("6000.00", "L8" to "yes", "S4" to "unsure")))
        unsure.tax.credits.toPlainString() shouldBe "0.00"
        unsure.codes() shouldContain "public_debts_unsure"
    }

    @Test
    fun `the cashless credit shows the article 22d`() {
        val c = compute(input(rentAnswers("6000.00", "L8" to "yes")))
        c.steps.single { it.id == "credit.cashless" }.article shouldBe "ЗДДФЛ чл. 22д"
    }

    @Test
    fun `no discount for a refund, for public debts or when they are not clear`() {
        compute(employee("18000.00", "2500.00")).tax.discount.eligible shouldBe false
        compute(input(rentAnswers("6000.00", "S4" to "yes"))).tax.discount.eligible shouldBe false
        compute(input(rentAnswers("6000.00", "S4" to "unsure"))).tax.discount.eligible shouldBe false
    }

    @Test
    fun `no incomes gives a zero result`() {
        val c =
            compute(input(mapOf("S1" to listOf("none"), "S2" to "yes", "S5" to listOf("pension"), "S6" to "no", "S7" to listOf("none"))))
        c.incomes.shouldBeEmpty()
        c.tax.result.toPlainString() shouldBe "0.00"
        c.totalBase.toPlainString() shouldBe "0.00"
        c.issues.shouldBeEmpty()
        c.tax.discount.eligible shouldBe false
    }

    @Test
    fun `verify lists only the provisional parameters that were used`() {
        val c = compute(employee("18000.00", "1800.00"))
        c.verify shouldBe listOf("relief.order")
    }

    @Test
    fun `every income, relief, step and issue carries provenance`() {
        val a =
            answers(
                listOf("employed", "rent"),
                "E1" to "1",
                "R1" to "1",
                "R2" to "individual",
                "R3" to "6000.00",
                "R4" to "none",
                "R5" to "no",
            )
        val withReliefs = a + mapOf("L3" to "yes", "S3" to "yes", "L1" to "no", "L2" to "no", "L8" to "yes", "S2" to "unsure")
        val c = compute(input(withReliefs, listOf(employer("e1", "18000.00", "1000.00")), mapOf("children.count" to "2")))
        c.incomes.forEach { it.refs.shouldNotBeEmpty() }
        c.reliefs.forEach { it.refs.shouldNotBeEmpty() }
        c.steps.forEach { it.refs.shouldNotBeEmpty() }
        c.issues.shouldNotBeEmpty()
        c.issues.forEach { it.refs.shouldNotBeEmpty() }
        c.steps.map { it.id } shouldContainAll
            listOf("base.total", "base.taxable", "tax.due", "tax.result", "relief.children", "credit.cashless")
        c.steps.all { it.article != null || it.id.startsWith("income") || it.id.startsWith("base") || it.id == "tax.result" } shouldBe true
    }

    @Test
    fun `scope hooks leave the value open and say so`() {
        val sale = compute(input(answers(listOf("sale"), "P1" to listOf("other"), "P7" to "a painting")))
        sale.issues.single { it.code == "sales_needs_accountant" }.severity shouldBe Severity.ERROR
        val noDeed = compute(input(answers(listOf("sale"), "P1" to listOf("securities"))))
        noDeed.issues.single { it.code == "sale_item_missing" }.severity shouldBe Severity.ERROR
        val exempt =
            compute(input(answers(listOf("sale"), "P1" to listOf("realestate"), "P2" to "gt5", "P3" to "no", "P4" to "2015-05-01")))
        exempt.codes().shouldBeEmpty()
        val abroad = compute(input(answers(listOf("abroad"))))
        abroad.issues.single { it.code == "abroad_needs_accountant" }.severity shouldBe Severity.ERROR
        val self =
            compute(
                input(
                    answers(
                        listOf("freelance"),
                        "F1" to "civil",
                        "F2" to listOf("companies"),
                        "F3" to "yes",
                        "F4" to "none",
                        "F6" to "800.00",
                        "F7" to "12",
                    ),
                ),
            )
        self.equalisation shouldNotBe null
        self.codes() shouldBe listOf("company_income_missing", "selfinsured_kind_missing")
    }

    @Test
    fun `a person who is not resident is not covered`() {
        compute(
            employee("100.00", "10.00", mapOf("S2" to "no")),
        ).issues.single { it.code == "non_resident_not_supported" }.severity shouldBe
            Severity.ERROR
        compute(employee("100.00", "10.00", mapOf("S2" to "unsure"))).codes() shouldBe listOf("resident_unsure")
    }
}
