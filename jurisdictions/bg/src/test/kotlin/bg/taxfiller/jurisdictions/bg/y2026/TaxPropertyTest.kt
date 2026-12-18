package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdictions.bg.Money
import bg.taxfiller.jurisdictions.bg.y2026.Cases.compute
import bg.taxfiller.jurisdictions.bg.y2026.Cases.employee
import io.kotest.common.ExperimentalKotest
import io.kotest.matchers.comparables.shouldBeGreaterThanOrEqualTo
import io.kotest.matchers.comparables.shouldBeLessThanOrEqualTo
import io.kotest.matchers.shouldBe
import io.kotest.property.Arb
import io.kotest.property.PropTestConfig
import io.kotest.property.arbitrary.long
import io.kotest.property.arbitrary.map
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Test
import java.math.BigDecimal

/**
 * TP07: properties of the 2026 computation of one employee over random synthetic incomes: money at two places, no
 * negative tax from non-negative input, tax never falling when the income rises, the currency of the pack. Fixed seed.
 */
@OptIn(ExperimentalKotest::class)
class TaxPropertyTest {
    private val config = PropTestConfig(seed = 20261218L, iterations = 150)
    private val incomes = Arb.long(0L, 50_000_000L).map { BigDecimal.valueOf(it, 2) } // up to 500 000.00

    private fun due(income: BigDecimal) = compute(employee(income.toPlainString(), "0.00")).tax.due

    @Test
    fun `tax is never negative, has two places and is the rounded rate of the taxable base`() =
        runBlocking<Unit> {
            checkAll(config, incomes) { income ->
                val c = compute(employee(income.toPlainString(), "0.00"))
                c.tax.due shouldBeGreaterThanOrEqualTo BigDecimal.ZERO
                c.tax.due.scale() shouldBe Money.SCALE
                c.taxableBase shouldBeGreaterThanOrEqualTo BigDecimal.ZERO
                c.taxableBase shouldBeLessThanOrEqualTo c.totalBase
                c.tax.due shouldBe Money.round(Money.percentOf(c.taxableBase, BigDecimal(c.tax.rate)))
                c.currency shouldBe "EUR"
                c.taxYear shouldBe 2026
            }
        }

    @Test
    fun `tax does not fall when the income rises`() =
        runBlocking<Unit> {
            checkAll(config, incomes, incomes) { a, b ->
                val (lo, hi) = if (a <= b) a to b else b to a
                due(lo) shouldBeLessThanOrEqualTo due(hi)
            }
        }

    @Test
    fun `the result is due minus credits minus withheld, and withheld tax is never invented`() =
        runBlocking<Unit> {
            checkAll(config, incomes, Arb.long(0L, 5_000_000L).map { BigDecimal.valueOf(it, 2) }) { income, withheld ->
                val c = compute(employee(income.toPlainString(), withheld.toPlainString()))
                c.tax.afterDeductions shouldBe Money.round(c.tax.due - c.tax.credits - c.tax.withheld)
                c.tax.result shouldBe Money.round(c.tax.afterDeductions - c.tax.advancePaid)
                c.tax.withheld shouldBe Money.round(withheld)
            }
        }
}
