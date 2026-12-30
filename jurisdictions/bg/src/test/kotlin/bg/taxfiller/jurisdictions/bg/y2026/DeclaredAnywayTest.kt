package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdictions.bg.TestPacks
import bg.taxfiller.jurisdictions.bg.model.Severity
import bg.taxfiller.jurisdictions.bg.y2026.Cases.codes
import bg.taxfiller.jurisdictions.bg.y2026.Cases.compute
import bg.taxfiller.jurisdictions.bg.y2026.Cases.employee
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test

/** L3-10 (what is declared whatever the income) and L3-16 (a 2025 return in leva is paid in euro). */
class DeclaredAnywayTest {
    private val year2025 = Bg2026Calculator().calculatorOf(TestPacks.bg2025)

    @Test
    fun `shares abroad and large loans warn that their appendices are not prepared, in both years`() {
        val case = employee("20000.00", "2000.00", mapOf("S7" to listOf("holdings_abroad", "large_loan")))
        listOf(compute(case), year2025.calculate(case).computation).forEach { c ->
            c.codes() shouldBe listOf("holdings_abroad_not_prepared", "loans_not_prepared")
            c.issues.map { it.severity }.toSet() shouldBe setOf(Severity.WARNING)
            c.issues[0].text.bg shouldContain "Приложение 8"
            c.issues[1].text.bg shouldContain "Приложение 11"
        }
        compute(employee("20000.00", "2000.00", mapOf("S7" to listOf("none")))).issues.shouldBeEmpty()
    }

    @Test
    fun `the 2025 tax to pay is shown in euro beside the leva, and so is a refund`() {
        val pay = year2025.calculate(employee("20000.00", "1000.00")).computation
        val step = pay.steps.single { it.id == "payment.euro.to_pay" }
        step.value.toPlainString() shouldBe "1000.00"
        step.label.bg shouldContain "1000.00 лв. са 511.29 €"
        step.label.en shouldContain "paid only in euro"
        val refund = year2025.calculate(employee("20000.00", "2100.50")).computation
        // row 12 is cut to whole leva: 100.50 becomes 100; 100 / 1.95583 = 51.13
        refund.steps
            .single { it.id == "payment.euro.to_refund" }
            .label.bg shouldContain "100.00 лв. са 51.13 €"
        val even = year2025.calculate(employee("20000.00", "2000.00")).computation
        even.steps.none { it.id.startsWith("payment.") } shouldBe true
        compute(employee("20000.00", "1000.00")).steps.none { it.id.startsWith("payment.") } shouldBe true
    }
}
