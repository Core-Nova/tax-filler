package bg.taxfiller.accounting.books

import bg.taxfiller.accounting.model.books.AccountingPlan
import bg.taxfiller.accounting.model.books.AssetTaxCap
import bg.taxfiller.accounting.model.books.AssetTaxRules
import bg.taxfiller.accounting.model.books.ConditionalRate
import bg.taxfiller.accounting.model.books.Disposal
import bg.taxfiller.accounting.model.books.FixedAsset
import bg.taxfiller.accounting.model.books.TaxPlan
import bg.taxfiller.accounting.service.books.Depreciation
import io.kotest.common.runBlocking
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.property.Arb
import io.kotest.property.arbitrary.int
import io.kotest.property.arbitrary.long
import io.kotest.property.checkAll
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate
import java.time.YearMonth
import java.util.UUID

/** The arithmetic of the two plans: nothing is lost to rounding, nothing goes past the end. */
class DepreciationTest {
    private val start: YearMonth = YearMonth.of(2026, 5)
    private val unknown = AssetTaxRules { _, _ -> null }

    private fun asset(
        cost: BigDecimal,
        plan: AccountingPlan? = null,
        tax: TaxPlan? = null,
    ) = FixedAsset(
        inventoryNumber = "1",
        name = "Примерен актив",
        acquiredOn = LocalDate.of(2026, 4, 20),
        cost = cost,
        assetAccountId = UUID.randomUUID(),
        depreciationAccountId = UUID.randomUUID(),
        expenseAccountId = UUID.randomUUID(),
        accounting = plan,
        tax = tax,
    )

    @Test
    fun `the accounting plan starts at nothing, never falls, and ends exactly at cost less residual`() =
        runBlocking<Unit> {
            checkAll(Arb.long(1L..99_999_999L), Arb.int(1..240), Arb.int(0..100)) { cents, months, residualShare ->
                val cost = BigDecimal.valueOf(cents, 2)
                val residual = BigDecimal.valueOf(cents * residualShare / 100, 2)
                val asset = asset(cost, AccountingPlan(start, months, residual))
                Depreciation.accounting(asset, start.minusMonths(1)).signum() shouldBe 0
                Depreciation.accounting(asset, start.plusMonths(months - 1L)).compareTo(cost - residual) shouldBe 0
                Depreciation.accounting(asset, start.plusYears(50)).compareTo(cost - residual) shouldBe 0
                val years = Depreciation.accountingYears(asset)
                years.sumOf { it.amount }.compareTo(cost - residual) shouldBe 0
                years.sumOf { it.months } shouldBe months
                years.all { it.amount.signum() >= 0 } shouldBe true
            }
        }

    @Test
    fun `the month of a disposal is the last one`() {
        val asset = asset(BigDecimal("1200.00"), AccountingPlan(start, 12)).copy(disposal = Disposal(LocalDate.of(2026, 7, 3), "x"))
        Depreciation.accounting(asset, YearMonth.of(2027, 12)) shouldBe BigDecimal("300.00")
        Depreciation.accountingYears(asset).map { it.months } shouldContainExactly listOf(3)
    }

    @Test
    fun `the tax plan takes the months of the first year, stops at the value and marks a rate over the cap`() {
        val plan = TaxPlan("TEST", BigDecimal("1000.00"), BigDecimal("40.00"), start, BigDecimal("100.00"))
        val years = Depreciation.taxYears(asset(BigDecimal("1000.00"), tax = plan), 2040, unknown)
        years.map { "${it.year} ${it.months} ${it.amount} ${it.left}" } shouldContainExactly
            listOf("2026 8 266.67 633.33", "2027 12 400.00 233.33", "2028 12 233.33 0.00")
        years.any { it.aboveCap } shouldBe false
        val capped = AssetTaxRules { year, _ -> AssetTaxCap(BigDecimal(if (year == 2026) "50" else "30"), "test") }
        Depreciation.taxYears(asset(BigDecimal("1000.00"), tax = plan), 2040, capped).map { it.aboveCap } shouldContainExactly
            listOf(false, true, true)
    }

    @Test
    fun `a rate that a condition of the category may allow is not over the cap, for assets bought in time`() {
        val plan = TaxPlan("TEST", BigDecimal("1000.00"), BigDecimal("50"), start)
        val option = ConditionalRate(BigDecimal("50"), LocalDate.of(2026, 1, 1))
        val rules = AssetTaxRules { _, _ -> AssetTaxCap(BigDecimal("25"), "test", listOf(option)) }
        val bought = asset(BigDecimal("1000.00"), tax = plan)
        Depreciation.taxYears(bought, 2040, rules).any { it.aboveCap } shouldBe false
        val earlier = bought.copy(acquiredOn = LocalDate.of(2025, 12, 31))
        Depreciation.taxYears(earlier, 2040, rules).all { it.aboveCap } shouldBe true
    }
}
