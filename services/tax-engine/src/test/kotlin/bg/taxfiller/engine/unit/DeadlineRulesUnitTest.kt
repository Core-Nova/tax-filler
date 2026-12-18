package bg.taxfiller.engine.unit

import bg.taxfiller.engine.rules.DeadlineCalendar
import bg.taxfiller.engine.rules.DeadlinePack
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.time.YearMonth

/** The due dates `deadlines.yaml` rules make, on a made-up year 2031 and its own rules: no Spring, no class path pack. */
class DeadlineCalendarUnitTest {
    private val pack = DeadlinePack.parse(BASE)

    private fun due(
        rule: String,
        period: String,
    ): LocalDate =
        DeadlineCalendar
            .occurrences(pack)
            .single { it.rule.key == rule && it.period == period }
            .due

    @Test
    fun `a monthly rule makes twelve deadlines in the month after each period, December in the next year`() {
        val vat = DeadlineCalendar.occurrences(pack).filter { it.rule.key == "vat" }
        vat shouldHaveSize 12
        vat.first().period shouldBe "2031-01"
        vat.last().period shouldBe "2031-12"
        due("vat", "2031-03") shouldBe LocalDate.parse("2031-04-14")
        due("vat", "2031-12") shouldBe LocalDate.parse("2032-01-14")
    }

    @Test
    fun `a quarterly rule lists only its quarters, in order, whatever order the file gives`() {
        DeadlineCalendar
            .occurrences(pack)
            .filter { it.rule.key == "advance" }
            .map { it.period to it.due.toString() } shouldContainExactly listOf("2031-Q1" to "2031-04-30", "2031-Q3" to "2031-10-30")
    }

    @Test
    fun `a quarterly rule without quarters has all four and the fourth falls in the next year`() {
        val all = DeadlinePack.parse(BASE.replace("    quarters: [3, 1]\n", ""))
        val advance = DeadlineCalendar.occurrences(all).filter { it.rule.key == "advance" }
        advance.map { it.period } shouldContainExactly listOf("2031-Q1", "2031-Q2", "2031-Q3", "2031-Q4")
        advance.last().due shouldBe LocalDate.parse("2032-01-30")
    }

    @Test
    fun `a yearly rule makes one deadline for the year, four months after December`() {
        DeadlineCalendar.occurrences(pack).filter { it.rule.key == "annual" }.map { it.period } shouldContainExactly listOf("2031")
        due("annual", "2031") shouldBe LocalDate.parse("2032-04-30")
    }

    @Test
    fun `occurrences come in rule order and then period order`() {
        DeadlineCalendar.occurrences(pack).map { it.rule.key }.distinct() shouldContainExactly listOf("vat", "advance", "annual")
        DeadlineCalendar.occurrences(pack) shouldHaveSize 15
    }

    @Test
    fun `last follows the month length, a leap year included`() {
        val lastDay = BASE.replace("{ monthsAfterPeriod: 1, day: 14 }", "{ monthsAfterPeriod: 1, day: last }")
        val common = DeadlineCalendar.occurrences(DeadlinePack.parse(lastDay)).single { it.rule.key == "vat" && it.period == "2031-01" }
        val leap =
            DeadlineCalendar
                .occurrences(DeadlinePack.parse(lastDay.replace("taxYear: 2031", "taxYear: 2028")))
                .single { it.rule.key == "vat" && it.period == "2028-01" }
        common.due shouldBe LocalDate.parse("2031-02-28")
        leap.due shouldBe LocalDate.parse("2028-02-29")
    }

    @Test
    fun `zero months after the period keeps the deadline in the period's own last month`() {
        val rule =
            pack.deadlines.first { it.key == "vat" }.copy(
                due =
                    pack.deadlines
                        .first()
                        .due
                        .copy(monthsAfterPeriod = 0, day = "15"),
            )
        DeadlineCalendar.dueFor(rule, YearMonth.of(2031, 6)) shouldBe LocalDate.parse("2031-06-15")
    }

    @Test
    fun `a date that does not exist is a pack error that names the rule`() {
        val bad = BASE.replace("{ monthsAfterPeriod: 1, day: 14 }", "{ monthsAfterPeriod: 1, day: 31 }")
        val e = shouldThrow<IllegalArgumentException> { DeadlinePack.parse(bad) }
        generateSequence<Throwable>(e) { it.cause }.last().message shouldContain "deadline vat: no such date"
    }

    @Test
    fun `the correction window runs from the return's deadline to the correction limit, in file order`() {
        val window = DeadlineCalendar.correctionWindows(pack).single()
        window.correction.returnRule shouldBe "annual"
        window.period shouldBe "2031"
        window.filingDeadline shouldBe LocalDate.parse("2032-04-30")
        window.correctionLimit shouldBe LocalDate.parse("2032-09-30")
    }

    companion object {
        /** Three rules (month, quarter with Q1 and Q3, year), three services, one fine and one correction. */
        val BASE =
            """
            taxYear: 2031
            currency: EUR
            deadlines:
              - key: vat
                title: { bg: 'ДДС', en: 'VAT' }
                period: month
                due: { monthsAfterPeriod: 1, day: 14 }
                legalRef: 'Art. 1'
                penalty: late
              - key: advance
                title: { bg: 'Аванс', en: 'Advance' }
                period: quarter
                quarters: [3, 1]
                due: { monthsAfterPeriod: 1, day: 30 }
                legalRef: 'Art. 2'
              - key: annual
                title: { bg: 'Годишна', en: 'Annual' }
                period: year
                due: { monthsAfterPeriod: 4, day: 30 }
                legalRef: 'Art. 3'
            obligations:
              - { serviceKey: vat_monthly, entityKinds: [sole_trader, company], deadlines: [vat] }
              - { serviceKey: tax_advance, entityKinds: [person], deadlines: [advance] }
              - { serviceKey: personal_return, entityKinds: [person, sole_trader], deadlines: [annual, vat] }
            penalties:
              - { key: late, legalRef: 'Art. 4', min: '10.00', max: '100.00', repeatMax: '200.00', verify: true }
            corrections:
              - returnRule: annual
                correctionDue: { monthsAfterPeriod: 9, day: 30 }
                legalRef: 'Art. 5'
            """.trimIndent()
    }
}

/** What `deadlines.yaml` is refused for at load, one reason per test. */
class DeadlinePackChecksUnitTest {
    private val base = DeadlineCalendarUnitTest.BASE

    private fun reason(yaml: String): String {
        val e = shouldThrow<IllegalArgumentException> { DeadlinePack.parse(yaml) }
        return generateSequence<Throwable>(e) { it.cause }.last().message ?: ""
    }

    @Test
    fun `the base file is valid and keeps what it was given`() {
        val pack = DeadlinePack.parse(base)
        pack.taxYear shouldBe 2031
        pack.deadlines.map { it.key } shouldContainExactly listOf("vat", "advance", "annual")
        pack.deadlines.all { it.verify } shouldBe true
        pack.penalties
            .single()
            .max
            ?.toPlainString() shouldBe "100.00"
    }

    @Test
    fun `a file without deadlines is refused`() {
        reason("taxYear: 2031\ncurrency: EUR\ndeadlines: []\nobligations: []") shouldContain "lists no deadlines"
    }

    @Test
    fun `two deadlines with one key are refused`() {
        reason(base.replace("- key: annual", "- key: vat")) shouldContain "two deadlines with one key"
    }

    @Test
    fun `a key that is not snake case is refused`() {
        reason(base.replace("- key: advance", "- key: Advance")) shouldContain "not snake_case"
    }

    @Test
    fun `a deadline without a legal reference is refused`() {
        reason(base.replace("legalRef: 'Art. 3'", "legalRef: ' '")) shouldContain "needs a legalRef"
    }

    @Test
    fun `an unknown period is refused`() {
        reason(base.replace("period: year", "period: week")) shouldContain "unknown period 'week'"
    }

    @Test
    fun `quarters belong to a quarterly rule only`() {
        reason(base.replace("period: month", "period: month\n    quarters: [1]")) shouldContain "quarters only with period quarter"
    }

    @Test
    fun `quarters must be distinct numbers from one to four`() {
        reason(base.replace("quarters: [3, 1]", "quarters: [5]")) shouldContain "distinct numbers 1 to 4"
        reason(base.replace("quarters: [3, 1]", "quarters: [1, 1]")) shouldContain "distinct numbers 1 to 4"
        reason(base.replace("quarters: [3, 1]", "quarters: []")) shouldContain "distinct numbers 1 to 4"
    }

    @Test
    fun `months after the period are limited to two years`() {
        reason(base.replace("{ monthsAfterPeriod: 4, day: 30 }", "{ monthsAfterPeriod: 25, day: 30 }")) shouldContain
            "monthsAfterPeriod must be 0 to 24"
    }

    @Test
    fun `a day is one to thirty-one or last`() {
        reason(base.replace("{ monthsAfterPeriod: 1, day: 14 }", "{ monthsAfterPeriod: 1, day: 0 }")) shouldContain "day must be 1 to 31"
        reason(base.replace("{ monthsAfterPeriod: 1, day: 14 }", "{ monthsAfterPeriod: 1, day: first }")) shouldContain
            "day must be 1 to 31"
    }

    @Test
    fun `a fine the deadline names must exist`() {
        reason(base.replace("penalty: late", "penalty: nothing")) shouldContain "unknown penalty 'nothing'"
    }

    @Test
    fun `an obligation needs known entity kinds and at least one known deadline`() {
        reason(base.replace("[person], deadlines: [advance]", "[trust], deadlines: [advance]")) shouldContain "entity kinds"
        reason(base.replace("deadlines: [advance]", "deadlines: []")) shouldContain "lists no deadlines"
        reason(base.replace("deadlines: [advance]", "deadlines: [advance, ghost]")) shouldContain "unknown deadline 'ghost'"
    }

    @Test
    fun `a deadline that no obligation brings is refused`() {
        reason(base.replace("deadlines: [advance]", "deadlines: [vat]")) shouldContain "advance is in no obligation"
    }

    @Test
    fun `fine amounts are non-negative with at most two decimals and in order`() {
        reason(base.replace("min: '10.00'", "min: '-1.00'")) shouldContain "non-negative with at most 2 decimals"
        reason(base.replace("max: '100.00'", "max: '100.005'")) shouldContain "non-negative with at most 2 decimals"
        reason(base.replace("min: '10.00'", "min: '150.00'")) shouldContain "min above max"
        reason(base.replace("repeatMax: '200.00'", "repeatMax: '50.00'")) shouldContain "repeatMax below max"
    }

    @Test
    fun `a fine with no amount must be marked verify, and a converted amount stays verify`() {
        val noAmount = base.replace("penalties:\n", "penalties:\n  - { key: unknown_fine, legalRef: 'Art. 6', verify: false }\n")
        reason(noAmount) shouldContain "has no amount and is not marked verify"
        val converted = base.replace("verify: true }", "verify: false, convertedFrom: { currency: BGN, max: '195.58' } }")
        reason(converted) shouldContain "a converted amount stays verify"
    }

    @Test
    fun `a correction names a yearly deadline and ends after it`() {
        reason(base.replace("returnRule: annual", "returnRule: ghost")) shouldContain "unknown deadline 'ghost'"
        reason(base.replace("returnRule: annual", "returnRule: vat")) shouldContain "only a yearly return can be corrected"
        reason(
            base.replace("correctionDue: { monthsAfterPeriod: 9, day: 30 }", "correctionDue: { monthsAfterPeriod: 4, day: 30 }"),
        ) shouldContain
            "the limit must be after the return's deadline"
    }

    @Test
    fun `service keys and entity kinds of a deadline come in file order and in the order of the known kinds`() {
        val pack = DeadlinePack.parse(base)
        pack.serviceKeysOf("vat") shouldContainExactly listOf("vat_monthly", "personal_return")
        pack.entityKindsOf("vat") shouldContainExactly listOf("company", "sole_trader", "person")
        pack.entityKindsOf("advance") shouldContainExactly listOf("person")
        pack.serviceKeysOf("ghost").shouldBeEmpty()
    }
}
