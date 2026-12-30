package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdiction.CalculationInput
import bg.taxfiller.jurisdiction.CaseDocumentItem
import bg.taxfiller.jurisdictions.bg.TestPacks
import bg.taxfiller.jurisdictions.bg.model.Computation
import bg.taxfiller.jurisdictions.bg.model.InsurableLimit
import bg.taxfiller.jurisdictions.bg.model.Severity
import bg.taxfiller.jurisdictions.bg.y2026.Cases.answers
import bg.taxfiller.jurisdictions.bg.y2026.Cases.codes
import bg.taxfiller.jurisdictions.bg.y2026.Cases.compute
import bg.taxfiller.jurisdictions.bg.y2026.Cases.employer
import bg.taxfiller.jurisdictions.bg.y2026.Cases.input
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** L3-04 to L3-08: farmers, limits per month, employment in the same year, the kind of insurance and the months. */
class SelfInsuredRulesTest {
    private val year2025 = Bg2026Calculator().calculatorOf(TestPacks.bg2025)

    private fun case(
        gross: String,
        vararg more: Pair<String, Any?>,
    ): CalculationInput {
        val base = answers(listOf("freelance"), "F1" to listOf("civil"), "F2" to listOf("individuals"), "F3" to "yes", "F4" to "none")
        return input(base + mapOf("F3A" to "pension_health", "F5" to gross, "F6" to "800.00", "F7" to 12) + more)
    }

    private fun Computation.due(): String = equalisation!!.contributionsDue.toPlainString()

    private fun Computation.balance(): String = equalisation!!.balance.toPlainString()

    private fun own(
        code: String,
        gross: String,
    ) = CaseDocumentItem("own-$code", "own_business_income", "TYPED", mapOf("income_code" to code, "gross_amount" to gross))

    @Test
    fun `every month has its own minimum and maximum`() {
        // 2026: 580 a month; 7 x 580 + 5 x 620.20 = 7161.00
        val low = compute(case("9280.00", "F6" to "580.00"))
        low.equalisation!!.insurableIncome.toPlainString() shouldBe "7161.00"
        low.equalisation.limit shouldBe InsurableLimit.MINIMUM
        low.due() shouldBe "1990.76"
        // 2025: 4000 a month; 3 x 3750 + 9 x 4000 = 47250.00
        val high = year2025.calculate(case("64000.00", "F6" to "4000.00")).computation
        high.equalisation!!.insurableIncome.toPlainString() shouldBe "47250.00"
        high.equalisation.limit shouldBe InsurableLimit.MAXIMUM
        high.due() shouldBe "13135.50"
    }

    @Test
    fun `a year that does not divide evenly over the months loses no cent`() {
        // 13333.33 - 3333.33 = 10000.00 over 12 months of 833.33...
        val c = compute(case("13333.33"))
        c.equalisation!!.insurableIncome.toPlainString() shouldBe "10000.00"
        c.equalisation.limit shouldBe InsurableLimit.NONE
    }

    @Test
    fun `the kind of insurance decides the rates of what is due and of the advance`() {
        val sickness = compute(case("20000.00", "F3A" to "sickness"))
        sickness.due() shouldBe "4695.00"
        sickness.equalisation!!.sicknessDue!!.toPlainString() shouldBe "525.00"
        sickness.balance() shouldBe "1690.20"
        val health = compute(case("20000.00", "F3A" to "health_only"))
        health.due() shouldBe "1200.00"
        health.balance() shouldBe "432.00"
        health.equalisation!!.sicknessDue shouldBe null
        health.issues.shouldBeEmpty()
    }

    @Test
    fun `a case from before the question keeps its result and is warned`() {
        val c = compute(case("20000.00", "F3A" to null))
        c.due() shouldBe "4170.00"
        c.balance() shouldBe "1501.20"
        c.issues.single().code shouldBe "selfinsured_kind_missing"
        c.issues.single().severity shouldBe Severity.WARNING
    }

    @Test
    fun `the minimum every month follows the change of the minimum`() {
        val c = compute(case("3000.00", "F6A" to "minimum", "F6" to null))
        c.equalisation!!
            .months
            .map { it.advanceIncome.toPlainString() }
            .distinct() shouldBe listOf("550.66", "620.20")
        c.balance() shouldBe "0.00"
        c.issues.shouldBeEmpty()
        // with another amount the amount is needed
        compute(case("3000.00", "F6A" to "amount", "F6" to null)).codes() shouldBe listOf("answer_missing")
    }

    @Test
    fun `the months the person names win over the assumption, and must be as many as given`() {
        val named = compute(case("3000.00", "F6A" to "minimum", "F7" to 5, "F7A" to listOf("12", "8", "9", "10", "11")))
        named.equalisation!!.months.map { it.month } shouldBe listOf(8, 9, 10, 11, 12)
        named.issues.shouldBeEmpty()
        val wrong = compute(case("3000.00", "F6A" to "minimum", "F7" to 5, "F7A" to listOf("8", "9")))
        wrong.issues.single { it.code == "selfinsured_months_invalid" }.severity shouldBe Severity.ERROR
    }

    @Test
    fun `employment in the same year keeps the estimate and sends the person to an accountant`() {
        val base = case("8000.00", "F7" to 4, "F7A" to listOf("9", "10", "11", "12"))
        val c =
            compute(
                input(
                    base.answers + mapOf("S1" to listOf("employed", "freelance"), "E1" to "1"),
                    listOf(employer("e", "24000.00", "2400.00")),
                ),
            )
        // 4 x 2300.00 - 24000.00 is below zero: nothing due by the estimate, though 333.60 would be due month by month
        c.due() shouldBe "0.00"
        val issue = c.issues.single { it.code == "selfinsured_employment_estimate" }
        issue.severity shouldBe Severity.WARNING
        issue.text.bg.contains("образец 2004") shouldBe true
    }

    @Test
    fun `a registered farmer has no yearly balance and no form 2004`() {
        val c = compute(case("60000.00", "F1" to listOf("farming"), "F1A" to "registered", "F6A" to "minimum"))
        c.equalisation shouldBe null
        c.attachments.map { it.id } shouldBe emptyList()
        c.totalBase.toPlainString() shouldBe "22066.34"
        c.tax.due.toPlainString() shouldBe "2206.63"
        c.partI.selfInsured shouldBe true
        c.issues.shouldBeEmpty()
        // the contributions are the advance ones: row 7 of Appendix 3 Part II, nothing in row 8
        c.formRows
            .single { it.code == "app3.contributions.advance_or_withheld" }
            .value
            .toPlainString() shouldBe "1933.66"
        c.formRows
            .single { it.code == "app3.contributions.final" }
            .value
            .toPlainString() shouldBe "0.00"
    }

    @Test
    fun `processed produce is equalised, and farming next to another activity goes to an accountant`() {
        val processed = compute(case("60000.00", "F1" to listOf("farming"), "F1A" to "other"))
        processed.equalisation!!.insurableIncome.toPlainString() shouldBe "26281.48"
        val base = case("0.00", "F1" to listOf("farming", "civil"), "F1A" to "registered", "F5" to null)
        val mixed = compute(base.copy(items = listOf(own("301", "10000.00"), own("307", "10000.00"))))
        mixed.equalisation shouldBe null
        // 9600.00 x 27.8% taken off 4000.00 + 7500.00
        mixed.totalBase.toPlainString() shouldBe "8831.20"
        mixed.issues.single { it.code == "selfinsured_farming_mixed" }.severity shouldBe Severity.WARNING
    }
}
