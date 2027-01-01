package bg.taxfiller.engine.advancetax

import bg.taxfiller.engine.model.AdvanceTaxCell
import bg.taxfiller.engine.model.AdvanceTaxIncome
import bg.taxfiller.engine.model.AdvanceTaxInput
import bg.taxfiller.engine.model.AdvanceTaxQuarter
import bg.taxfiller.engine.model.AdvanceTaxQuarterInput
import bg.taxfiller.engine.model.AdvanceTaxStatus
import bg.taxfiller.engine.model.AdvanceTaxSums
import bg.taxfiller.engine.rules.DueDates
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.rules.advancetax.AdvanceTaxCalculator
import bg.taxfiller.engine.rules.advancetax.AdvanceTaxPack
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.dataformat.yaml.YAMLFactory
import io.kotest.common.ExperimentalKotest
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.property.Arb
import io.kotest.property.PropTestConfig
import io.kotest.property.arbitrary.arbitrary
import io.kotest.property.arbitrary.boolean
import io.kotest.property.arbitrary.element
import io.kotest.property.arbitrary.int
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory
import java.math.BigDecimal

/** TX23: quarters computed by hand, what holds for any quarter, and the pack against the other files. */
@OptIn(ExperimentalKotest::class)
class AdvanceTaxTest {
    private val yaml = ObjectMapper(YAMLFactory()).findAndRegisterModules()
    private val packs = RulePacks()
    private val key = PackPaths.of(2026)
    private val pack = packs.advanceTax(key)
    private val calculator = AdvanceTaxCalculator(pack, DueDates(packs.deadlines(key), packs.holidays(key)))

    @TestFactory
    fun `golden quarters`(): List<DynamicTest> =
        requireNotNull(javaClass.getResourceAsStream("/golden-advance-tax/BG/2026/quarters.yaml"))
            .use { yaml.readTree(it) }
            .map { case -> DynamicTest.dynamicTest(case.path("name").textValue()) { check(case) } }

    private fun check(case: JsonNode) {
        val computed = calculator.compute(yaml.treeToValue(case.path("input"), AdvanceTaxInput::class.java))
        computed.quarters.associate { "${it.quarter}" to row(it) } shouldBe
            case
                .path("quarters")
                .properties()
                .asSequence()
                .associate { (quarter, row) -> quarter to row.map { it.textValue() } }
        sums(computed.quarters.last().yearToDate) shouldBe
            case
                .path("yearToDate")
                .properties()
                .asSequence()
                .associate { it.key to it.value.textValue() }
        computed.findings.map { it.code } shouldBe case.path("findings").map { it.textValue() }
    }

    private fun row(q: AdvanceTaxQuarter): List<String> =
        listOf(q.status.name, "${q.sums.tax}", "${q.toPay}", q.due?.let { "${it.due}" }.orEmpty(), cells(q.cells))

    private fun cells(cells: List<AdvanceTaxCell>): String = cells.joinToString(" ") { "${it.key}=${it.value}" }

    private fun sums(s: AdvanceTaxSums): Map<String, String> =
        mapOf(
            "income" to s.income,
            "expenses" to s.expenses,
            "taxable" to s.taxable,
            "contributions" to s.contributions,
            "base" to s.base,
            "tax" to s.tax,
            "withheld" to s.withheld,
            "paid" to s.paid,
        ).mapValues { "${it.value}" }

    @Test
    fun `a term on a Saturday moves to the next working day`() {
        val quarter = AdvanceTaxQuarterInput(3, listOf(AdvanceTaxIncome("306", BigDecimal("1000.00"))))
        val due =
            calculator
                .compute(AdvanceTaxInput(listOf(quarter)))
                .quarters
                .single()
                .due
        "${due?.due} ${due?.effectiveDue}" shouldBe "2026-10-31 2026-11-02"
    }

    @Test
    fun `a quarter without its incomes counts only in what was paid and is named as missing`() {
        val input =
            AdvanceTaxInput(
                listOf(
                    AdvanceTaxQuarterInput(1, paid = BigDecimal("50.00")),
                    AdvanceTaxQuarterInput(2, emptyList(), contributions = BigDecimal("10.00")),
                    AdvanceTaxQuarterInput(3, listOf(AdvanceTaxIncome("306", BigDecimal("100.00"))), contributions = BigDecimal("0.00")),
                ),
            )
        val computed = calculator.compute(input)
        computed.quarters.map { it.quarter } shouldBe listOf(2, 3)
        "${computed.quarters.last().yearToDate.paid}" shouldBe "50.00"
        computed.findings.map { "${it.code} ${it.ref}" } shouldBe listOf("advance_tax.quarter_missing 2026-Q1")
    }

    private val quarters =
        arbitrary {
            AdvanceTaxQuarterInput(
                quarter = Arb.int(1..4).bind(),
                incomes =
                    List(Arb.int(0..4).bind()) {
                        AdvanceTaxIncome(
                            kind = Arb.element("301", "304", "306", "307", "401", "403").bind(),
                            amount = BigDecimal(Arb.int(0..5_000_000).bind()).movePointLeft(2),
                            payerWithholds = Arb.boolean().bind(),
                        )
                    },
                contributions = BigDecimal(Arb.int(0..300_000).bind()).movePointLeft(2),
                paid = BigDecimal(Arb.int(0..100_000).bind()).movePointLeft(2),
            )
        }

    @Test
    fun `what holds for any quarter`(): Unit =
        runBlocking {
            checkAll(PropTestConfig(seed = 20261227L, iterations = 300), quarters) { input ->
                val computed = calculator.compute(AdvanceTaxInput(listOf(input))).quarters.single()
                val taxable = computed.lines.filter { !it.payerWithholds }.sumOf { it.taxable }
                (computed.sums.tax <= taxable) shouldBe true
                (computed.sums.tax - input.paid).compareTo(computed.toPay - computed.overpaid) shouldBe 0
                (computed.status == AdvanceTaxStatus.NO_ADVANCE_BY_LAW) shouldBe (input.quarter == 4)
                (computed.cells.isEmpty()) shouldBe (computed.sums.tax.signum() == 0)
                val more = input.copy(contributions = input.contributions?.plus(BigDecimal.TEN))
                val after = calculator.compute(AdvanceTaxInput(listOf(more))).quarters.single()
                (after.sums.tax <= computed.sums.tax) shouldBe true
            }
        }

    @Test
    fun `statutory expenses are those of the yearly return`() {
        val parameters = packs.jurisdictionPack(key).read("parameters.yaml")!!.decodeToString()
        pack.main.kinds.forEach { kind ->
            parameters shouldContain "key: expense.code.${kind.code}, value: '${kind.expensePercent.toPlainString()}'"
        }
    }

    @Test
    fun `a pack file with a mistake says what is wrong`() {
        val main = pack.main
        AdvanceTaxPack(main).problems(2026).shouldBeEmpty()
        AdvanceTaxPack(main).problems(2027).size shouldBe 1
        AdvanceTaxPack(main.copy(rules = main.rules.drop(1))).problems(2026) shouldContain "no text for rule advance_tax.quarter_missing"
        AdvanceTaxPack(main.copy(kinds = main.kinds + main.kinds.first())).problems(2026).size shouldBe 1
        AdvanceTaxPack(main.copy(kinds = main.kinds.map { it.copy(group = "x") })).problems(2026).isEmpty() shouldBe false
    }
}
