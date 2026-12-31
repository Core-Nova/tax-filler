package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdiction.CalculationInput
import bg.taxfiller.jurisdictions.bg.model.InsurableLimit
import bg.taxfiller.jurisdictions.bg.model.Severity
import bg.taxfiller.jurisdictions.bg.y2026.Cases.answers
import bg.taxfiller.jurisdictions.bg.y2026.Cases.codes
import bg.taxfiller.jurisdictions.bg.y2026.Cases.compute
import bg.taxfiller.jurisdictions.bg.y2026.Cases.employer
import bg.taxfiller.jurisdictions.bg.y2026.Cases.input
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

private fun selfInsured(
    gross: String,
    advance: String,
    months: Any = 12,
    details: Map<String, String?> = emptyMap(),
): CalculationInput =
    input(
        answers(
            listOf("freelance"),
            "F1" to "civil",
            "F2" to listOf("individuals"),
            "F3" to "yes",
            "F3A" to "pension_health",
            "F4" to "none",
            "F5" to gross,
            "F6" to advance,
            "F7" to months,
        ),
        details = details,
    )

private fun freelanceWith(vararg extra: Pair<String, Any?>) =
    input(answers(listOf("freelance"), "F1" to "civil", "F2" to listOf("individuals"), "F4" to "none", "F5" to "1000.00", *extra))

class EqualisationStepsTest {
    @Test
    fun `contributions on the activity income against the advance paid give a balance to pay`() {
        // 20000 - 25% = 15000; 19.8% = 2970.00, 8% = 1200.00; advance 12 x 800 = 9600: 1900.80 + 768.00
        val c = compute(selfInsured("20000.00", "800.00"))
        val e = c.equalisation!!
        e.activityIncome.toPlainString() shouldBe "15000.00"
        e.insurableIncome.toPlainString() shouldBe "15000.00"
        e.limit shouldBe InsurableLimit.NONE
        e.pensionDue.toPlainString() shouldBe "2970.00"
        e.healthDue.toPlainString() shouldBe "1200.00"
        e.contributionsDue.toPlainString() shouldBe "4170.00"
        e.advancePaid.toPlainString() shouldBe "2668.80"
        e.balance.toPlainString() shouldBe "1501.20"
        c.issues.shouldBeEmpty()
    }

    @Test
    fun `the contributions of the year reduce the base before tax`() {
        val c = compute(selfInsured("20000.00", "800.00"))
        c.incomes
            .single()
            .contributions
            .toPlainString() shouldBe "4170.00"
        c.incomes
            .single()
            .taxable
            .toPlainString() shouldBe "10830.00"
        c.tax.due.toPlainString() shouldBe "1083.00"
        c.verify shouldContain "selfinsured.rate.pension"
    }

    @Test
    fun `advance contributions above what is due are overpaid`() {
        val e = compute(selfInsured("12000.00", "2000.00")).equalisation!!
        e.contributionsDue.toPlainString() shouldBe "2502.00"
        e.advancePaid.toPlainString() shouldBe "6672.00"
        e.balance.toPlainString() shouldBe "-4170.00"
    }

    @Test
    fun `income above the sum of the monthly maxima is capped, each month with its own maximum`() {
        // 7 x 2111.64 + 5 x 2300.00 = 26281.48
        val e = compute(selfInsured("40000.00", "2000.00")).equalisation!!
        e.maximumTotal.toPlainString() shouldBe "26281.48"
        e.insurableIncome.toPlainString() shouldBe "26281.48"
        e.limit shouldBe InsurableLimit.MAXIMUM
        e.contributionsDue.toPlainString() shouldBe "7306.25"
        e.balance.toPlainString() shouldBe "634.25"
        e.months.size shouldBe 12
        e.months
            .first()
            .maximum
            .toPlainString() shouldBe "2111.64"
        e.months
            .last()
            .maximum
            .toPlainString() shouldBe "2300.00"
    }

    @Test
    fun `income below the sum of the monthly minima is raised to it`() {
        // 7 x 550.66 + 5 x 620.20 = 6955.62
        val e = compute(selfInsured("4000.00", "600.00")).equalisation!!
        e.minimumTotal.toPlainString() shouldBe "6955.62"
        e.insurableIncome.toPlainString() shouldBe "6955.62"
        e.limit shouldBe InsurableLimit.MINIMUM
        e.contributionsDue.toPlainString() shouldBe "1933.66"
    }

    @Test
    fun `months come from the detail when given and use each month's own limits`() {
        val c = compute(selfInsured("4000.00", "700.00", months = 5, details = mapOf("selfinsured.months" to "8,9,10,11,12")))
        val e = c.equalisation!!
        e.minimumTotal.toPlainString() shouldBe "3101.00"
        e.maximumTotal.toPlainString() shouldBe "11500.00"
        e.months.map { it.month } shouldBe listOf(8, 9, 10, 11, 12)
        c.issues.shouldBeEmpty()
    }

    @Test
    fun `without the months the first ones are assumed and a warning says so`() {
        val c = compute(selfInsured("4000.00", "700.00", months = 5))
        c.equalisation!!.months.map { it.month } shouldBe listOf(1, 2, 3, 4, 5)
        c.issues.single { it.code == "selfinsured_months_assumed" }.severity shouldBe Severity.WARNING
        val bad = compute(selfInsured("4000.00", "700.00", months = 5, details = mapOf("selfinsured.months" to "1,2,3")))
        bad.issues.single { it.code == "selfinsured_months_invalid" }.severity shouldBe Severity.ERROR
        bad.equalisation!!.months.size shouldBe 5
    }

    @Test
    fun `income insured through an employer lowers the cap and lifts the minimum`() {
        val base = selfInsured("40000.00", "1000.00")
        val employed =
            input(
                base.answers + mapOf("S1" to listOf("employed", "freelance"), "E1" to "1"),
                listOf(employer("e1", "20000.00", "2000.00")),
            )
        val e = compute(employed).equalisation!!
        e.employmentIncome.toPlainString() shouldBe "20000.00"
        e.insurableIncome.toPlainString() shouldBe "6281.48"
        e.limit shouldBe InsurableLimit.EMPLOYMENT
        val small = compute(employed.copy(answers = employed.answers + mapOf("F5" to "400.00"))).equalisation!!
        small.insurableIncome.toPlainString() shouldBe "300.00"
        small.limit shouldBe InsurableLimit.NONE
    }

    private fun employedToo(
        gross: String,
        vararg employment: Pair<String, Any?>,
    ): CalculationInput {
        val base = selfInsured(gross, "700.00", months = 2, details = mapOf("selfinsured.months" to "11,12"))
        val answers = base.answers + mapOf("S1" to listOf("employed", "freelance"), "E1" to "1") + employment
        return input(answers, listOf(employer("e1", "20000.00", "2000.00")), base.details)
    }

    @Test
    fun `employment by month takes its part of each month's maximum and never leaves less than zero`() {
        // November 2300.00 - 2000.00 = 300.00; December 2300.00 - 2500.00 is under zero; October is not a self-insured month
        val amounts = arrayOf("F8C10" to "9000.00", "F8C11" to "2000.00", "F8C12" to "2500.00")
        val c = compute(employedToo("8000.00", "F8" to listOf("10", "11", "12"), "F8A" to "differs", *amounts))
        val e = c.equalisation!!
        e.insurableIncome.toPlainString() shouldBe "300.00"
        e.limit shouldBe InsurableLimit.EMPLOYMENT
        e.months.map { it.employmentIncome?.toPlainString() } shouldBe listOf("2000.00", "2500.00")
        e.refs shouldContain "answer:F8C11"
        c.codes().shouldBeEmpty()
        c.verify shouldContain "selfinsured.employment_minimum"
    }

    @Test
    fun `the minimum in a month with employment is applied up to the rest of the maximum, with a warning`() {
        // 300.00 a month: November is raised to 620.20, December cut to 2300.00 - 2200.00
        val amounts = arrayOf("F8A" to "differs", "F8C11" to "500.00", "F8C12" to "2200.00")
        val c = compute(employedToo("800.00", "F8" to listOf("11", "12"), *amounts))
        c.equalisation!!.insurableIncome.toPlainString() shouldBe "720.20"
        c.codes() shouldBe listOf("selfinsured_employment_minimum")
    }

    @Test
    fun `without every monthly amount the estimate and its warning stay`() {
        val whole = compute(employedToo("8000.00"))
        whole.codes() shouldBe listOf("selfinsured_employment_estimate")
        val partly = compute(employedToo("8000.00", "F8" to listOf("11", "12"), "F8A" to "differs", "F8C11" to "500.00"))
        partly.codes() shouldBe listOf("selfinsured_employment_estimate")
        partly.equalisation!!.insurableIncome shouldBe whole.equalisation!!.insurableIncome
        partly.equalisation!!.months.map { it.employmentIncome } shouldBe listOf(null, null)
        val noAmount = compute(employedToo("8000.00", "F8" to listOf("11"), "F8A" to "same"))
        noAmount.codes() shouldBe listOf("selfinsured_employment_estimate")
    }

    @Test
    fun `contributions come off several freelance incomes in turn, with the same result as one income`() {
        val whole = compute(selfInsured("20000.00", "800.00"))
        val two =
            input(
                answers(
                    listOf("freelance"),
                    "F1" to "civil",
                    "F2" to listOf("companies", "individuals"),
                    "F3" to "yes",
                    "F4" to "none",
                    "F5" to "10000.00",
                    "F6" to "800.00",
                    "F7" to 12,
                ),
                listOf(Cases.certificate("c1", "10000.00", "0.00")),
            )
        val split = compute(two)
        split.incomes.size shouldBe 2
        split.totalBase shouldBe whole.totalBase
        split.taxableBase shouldBe whole.taxableBase
        split.equalisation!!.contributionsDue shouldBe whole.equalisation!!.contributionsDue
    }

    @Test
    fun `a person who does not insure themselves has no table, an unsure one is warned`() {
        compute(freelanceWith("F3" to "no")).equalisation shouldBe null
        val unsure = compute(freelanceWith("F3" to "unsure"))
        unsure.equalisation shouldBe null
        unsure.codes() shouldBe listOf("selfinsured_unsure")
    }

    @Test
    fun `a missing chosen income or an impossible month count is reported and the table is left out`() {
        val noAdvance = compute(freelanceWith("F3" to "yes", "F7" to 12))
        noAdvance.equalisation shouldBe null
        noAdvance.codes() shouldContain "answer_missing"
        // 13 months: the calculator refuses the count itself; in the service the interview drops the invalid answer first,
        // so there the case reads answer_missing (tax-engine's GoldenCasesTest checks that path)
        val tooMany = compute(selfInsured("1000.00", "500.00", months = 13))
        tooMany.equalisation shouldBe null
        tooMany.codes() shouldContain "invalid_amount"
    }
}
