package bg.taxfiller.engine.vat

import bg.taxfiller.engine.model.VatLedgerName
import bg.taxfiller.engine.model.VatLedgerRow
import bg.taxfiller.engine.model.VatReturnInput
import io.kotest.common.ExperimentalKotest
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import io.kotest.property.Arb
import io.kotest.property.PropTestConfig
import io.kotest.property.arbitrary.arbitrary
import io.kotest.property.arbitrary.int
import io.kotest.property.arbitrary.list
import io.kotest.property.arbitrary.map
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.math.RoundingMode

/** TX10: property tests of the sums of a month. Fixed seed; any rows, also of documents that make no sense. */
@OptIn(ExperimentalKotest::class)
class VatPropertyTest {
    private val config = PropTestConfig(seed = 20261227L, iterations = 300)

    private fun rows(ledger: VatLedgerName): Arb<List<VatLedgerRow>> {
        val totals = VatFixtures.pack.ledger(ledger).totals
        val columns = VatFixtures.pack.ledger(ledger).amountColumns - totals.keys
        val row =
            arbitrary { rs ->
                val sign = if (rs.random.nextInt(4) == 0) -1L else 1L
                val filled = columns.shuffled(rs.random).take(rs.random.nextInt(1, 5))
                VatFixtures.sale(1).copy(amounts = filled.associateWith { BigDecimal.valueOf(sign * rs.random.nextLong(0, 100_000_00), 2) })
            }
        return Arb.list(row, 0..12).map { list ->
            list.mapIndexed { i, r -> r.copy(number = i + 1, documentNumber = "%010d".format(i + 1)) }
        }
    }

    private val months: Arb<VatReturnInput> =
        arbitrary { rs ->
            val coefficient =
                BigDecimal.valueOf(
                    Arb
                        .int(0..100)
                        .sample(rs)
                        .value
                        .toLong(),
                    2,
                )
            VatFixtures
                .month(rows(VatLedgerName.SALES).sample(rs).value, rows(VatLedgerName.PURCHASES).sample(rs).value)
                .copy(registrant = VatFixtures.registrant.copy(coefficient = coefficient))
        }

    private fun sum(
        rows: List<VatLedgerRow>,
        vararg columns: String,
    ): BigDecimal = rows.flatMap { r -> columns.map { r.amount(it) } }.fold(BigDecimal.ZERO.setScale(2), BigDecimal::add)

    @Test
    fun `cells are the sums of their columns, and cells 50 and 60 are the difference of 20 and 40`() =
        runBlocking<Unit> {
            checkAll(config, months) { month ->
                val c = VatFixtures.compute(month)
                c.cell("01") shouldBe sum(month.sales, "11", "13", "14", "17", "19", "20", "21")
                c.cell("20") shouldBe sum(month.sales, "12", "15", "16", "18")
                c.cell("30") shouldBe sum(month.purchases, "9", "15")
                val partial = (sum(month.purchases, "13") * month.registrant.coefficient!!).setScale(2, RoundingMode.HALF_UP)
                c.cell("40") shouldBe sum(month.purchases, "11", "14") + partial
                c.cell("50") - c.cell("60") shouldBe c.cell("20") - c.cell("40")
                (c.cell("50").signum() == 0 || c.cell("60").signum() == 0) shouldBe true
                c.cell("70") + c.cell("71") shouldBe c.cell("50")
            }
        }

    @Test
    fun `the totals of the sales ledger agree with its parts, so no row has a wrong total`() =
        runBlocking<Unit> {
            checkAll(config, months) { month ->
                val c = VatFixtures.compute(month)
                c.salesTotals.columns.getValue("9") shouldBe sum(month.sales, "11", "13", "14", "17", "19", "20", "21")
                c.salesTotals.columns.getValue("10") shouldBe sum(month.sales, "12", "15", "16", "18")
                c.findings.map { it.code } shouldNotContain "row.sales_sums"
            }
        }

    @Test
    fun `the order of the rows does not change the return`() =
        runBlocking<Unit> {
            checkAll(config, months) { month ->
                val turned = month.copy(sales = month.sales.reversed(), purchases = month.purchases.reversed())
                VatFixtures.compute(turned).cells.map { it.amount } shouldBe VatFixtures.compute(month).cells.map { it.amount }
            }
        }

    @Test
    fun `what is written is read back with the same sums`() =
        runBlocking<Unit> {
            checkAll(PropTestConfig(seed = 20261227L, iterations = 60), months) { month ->
                val c = VatFixtures.compute(month)
                val read = VatFixtures.read(VatFixtures.files(month))
                read.declaredCells shouldBe c.cells.associate { it.cell to it.amount }
                VatFixtures.compute(month.copy(sales = read.sales, purchases = read.purchases)).cells shouldBe c.cells
            }
        }
}
