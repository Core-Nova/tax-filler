package bg.taxfiller.engine.payroll

import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.rules.payroll.PayrollCalendarDef
import bg.taxfiller.engine.rules.payroll.PayrollCodes
import bg.taxfiller.engine.rules.payroll.PayrollDeclarationsDef
import bg.taxfiller.engine.rules.payroll.PayrollMain
import bg.taxfiller.engine.rules.payroll.PayrollPack
import bg.taxfiller.engine.rules.payroll.PayrollPackCheck
import bg.taxfiller.engine.rules.payroll.PayrollRulesDef
import bg.taxfiller.engine.rules.payroll.PayrollTables
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory
import java.time.YearMonth

/** TX11: a mistake in the payroll files of a pack stops the service at start and says where it is. */
class PayrollPackCheckTest {
    private val good = PayrollFixtures.pack
    private val files = Files(good.main, good.tables, good.codes, good.calendar, good.declarations, PayrollRulesDef(1, good.rules))

    private data class Files(
        val main: PayrollMain,
        val tables: PayrollTables,
        val codes: PayrollCodes,
        val calendar: PayrollCalendarDef,
        val declarations: PayrollDeclarationsDef,
        val rules: PayrollRulesDef,
    ) {
        fun pack() = PayrollPack(main, tables, codes, calendar, declarations, rules)
    }

    @TestFactory
    fun `a pack file that does not agree with the others is refused`(): List<DynamicTest> =
        listOf(
            "2026-08 is not in exactly one period" to files.copy(main = good.main.copy(periods = good.main.periods.take(1))),
            "is in another year" to
                files.copy(calendar = good.calendar.copy(daysOff = good.calendar.daysOff.map { it.copy(date = it.date.plusYears(1)) })),
            "floor row 1 is there twice" to files.copy(tables = good.tables.copy(floors = good.tables.floors + good.tables.floors.first())),
            "common floors of 2026-01 are not 9" to
                files.copy(tables = good.tables.copy(commonFloors = good.tables.commonFloors.mapValues { it.value.take(8) })),
            "no text for line BASIC" to files.copy(codes = good.codes.copy(lines = good.codes.lines.drop(1))),
            "counts in unknown field 77" to
                files.copy(codes = good.codes.copy(absences = good.codes.absences.map { it.copy(field = "77") })),
            "payment role CIVIL is not there exactly once" to
                files.copy(declarations = good.declarations.copy(paymentKinds = good.declarations.paymentKinds.drop(1))),
            "no text for rule P01" to files.copy(rules = PayrollRulesDef(1, good.rules.drop(1))),
            "group STATE has no health rate in 2026-08" to
                files.copy(main = good.main.copy(contributions = good.main.contributions.filter { it.from != "2026-08" })),
        ).map { (message, broken) ->
            DynamicTest.dynamicTest(message) {
                shouldThrow<IllegalArgumentException> { PayrollPackCheck.require(broken.pack(), 2026) }.message!! shouldContain message
            }
        }

    private fun total(
        group: String,
        born: String,
        month: String,
    ) = good.main.contributions
        .filter { it.group.name == group && it.inForce(month) && it.categories == null && it.insuredKinds == null }
        .filter { it.born == null || it.born?.name == born }
        .let { defs -> defs.sumOf { it.employer }.toPlainString() to defs.sumOf { it.employee }.toPlainString() }

    @Test
    fun `the rates add up to the totals of the act`() {
        listOf("BEFORE_1960", "AFTER_1959").forEach { born ->
            total("EMPLOYEE", born, "2026-11") shouldBe ("18.52" to "13.78")
            total("STATE", born, "2026-07") shouldBe ("32.3" to "0")
            total("STATE", born, "2026-11") shouldBe ("25.8" to "6.5")
        }
    }

    @Test
    fun `labour categories add the occupational fund for employees and civil servants alike`() {
        listOf("EMPLOYEE", "STATE").forEach { group ->
            listOf(1 to "12", 2 to "7").forEach { (category, percent) ->
                val rows = good.main.contributions.filter { it.group.name == group && it.fund == "PROFESSIONAL" }
                rows.single { category in it.categories.orEmpty() }.run { "$employer $employee $from $to" } shouldBe "$percent 0 null null"
            }
        }
    }

    @Test
    fun `the tables have every row of the gazette, and nothing beyond`() {
        good.tables.floors.map { it.row } shouldBe (1..86).toList()
        good.tables.accidentRates.size shouldBe 87
        good.floor(YearMonth.of(2026, 7), 85, 3)?.toPlainString() shouldBe "550.66"
        good.floor(YearMonth.of(2026, 8), 85, 3)?.toPlainString() shouldBe "771.00"
        good.floor(YearMonth.of(2026, 8), 85, 4) shouldBe null
        good.accidentPercent(YearMonth.of(2026, 7), "10")?.toPlainString() shouldBe "0.7"
        good.accidentPercent(YearMonth.of(2026, 8), "10")?.toPlainString() shouldBe "0.9"
    }

    @Test
    fun `statutory expenses are those of the yearly return`() {
        val parameters = RulePacks().jurisdictionPack(PackPaths.of(2026)).read("parameters.yaml")!!.decodeToString()
        good.codes.civilKinds.forEach { kind ->
            parameters shouldContain "key: expense.code.${kind.code}, value: '${kind.expensePercent.toPlainString()}'"
        }
    }
}
