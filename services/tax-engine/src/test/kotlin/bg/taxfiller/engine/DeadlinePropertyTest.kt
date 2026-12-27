package bg.taxfiller.engine

import bg.taxfiller.engine.rules.DeadlineCalendar
import bg.taxfiller.engine.rules.DeadlinePack
import bg.taxfiller.engine.rules.DeadlineRule
import bg.taxfiller.engine.rules.DueRule
import bg.taxfiller.engine.rules.PackPaths
import io.kotest.common.ExperimentalKotest
import io.kotest.matchers.comparables.shouldBeGreaterThan
import io.kotest.matchers.shouldBe
import io.kotest.property.Arb
import io.kotest.property.PropTestConfig
import io.kotest.property.arbitrary.element
import io.kotest.property.arbitrary.int
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Test
import java.time.YearMonth

/** TP07: property-based tests of the deadline date rules. Fixed seed; the rules come from the real packs. */
@OptIn(ExperimentalKotest::class)
class DeadlinePropertyTest {
    private val config = PropTestConfig(seed = 20261218L, iterations = 1500)
    private val years = listOf(2025, 2026)
    private val rules = years.flatMap { DeadlinePack.load(PackPaths.of(it)).deadlines }.distinctBy { it.key }.filterNot(::isAbsolute)
    private val days = Arb.element((1..28).map { it.toString() } + DeadlinePack.LAST)

    /** A date with its own year (`2028-12-31`) does not follow the tax year. */
    private fun isAbsolute(rule: DeadlineRule) = rule.dates.orEmpty().any { it.length > DeadlinePack.MONTH_DAY_LENGTH }

    private fun months(
        year: Int,
        month: Int,
    ) = YearMonth.of(year, month)

    @Test
    fun `a deadline is never before the end of its period unless the rule says so, in any year`() =
        runBlocking<Unit> {
            checkAll(config, Arb.element(rules), Arb.int(1990..2100)) { rule, year ->
                DeadlineCalendar.occurrencesOf(rule, year).forEach { o ->
                    o.periodEnd shouldBe months(year, periodEndMonth(o.period)).atEndOfMonth()
                    if (!rule.duringPeriod) o.due shouldBeGreaterThan o.periodEnd
                }
            }
        }

    @Test
    fun `a generated rule falls months after the period, on its day or the last day of that month`() =
        runBlocking<Unit> {
            val template = rules.first()
            checkAll(config, Arb.int(1..24), days, Arb.int(1990..2100), Arb.int(1..12)) { after, day, year, month ->
                val rule = template.copy(due = DueRule(after, day))
                val last = months(year, month)
                val due = DeadlineCalendar.dueFor(rule, last)
                val target = last.plusMonths(after.toLong())
                months(due.year, due.monthValue) shouldBe target
                due.dayOfMonth shouldBe (if (day == DeadlinePack.LAST) target.lengthOfMonth() else day.toInt())
                due shouldBeGreaterThan last.atEndOfMonth()
            }
        }

    @Test
    fun `offsets are the same in every year, a year later is a year later`() =
        runBlocking<Unit> {
            checkAll(config, Arb.element(rules), Arb.int(1990..2099)) { rule, year ->
                val now = DeadlineCalendar.occurrencesOf(rule, year)
                val next = DeadlineCalendar.occurrencesOf(rule, year + 1)
                now.size shouldBe next.size
                now.zip(next).forEach { (a, b) ->
                    b.due.monthValue shouldBe a.due.monthValue
                    b.due.year - a.due.year shouldBe 1
                    // only 29 February and the last day of February differ in the day
                    if (a.due.monthValue != 2) b.due.dayOfMonth shouldBe a.due.dayOfMonth
                    b.period.removePrefix("${year + 1}") shouldBe a.period.removePrefix("$year")
                }
            }
        }

    @Test
    fun `occurrences are in period order and a rule has one per period it names`() =
        runBlocking<Unit> {
            checkAll(config, Arb.element(rules), Arb.int(1990..2100)) { rule, year ->
                val o = DeadlineCalendar.occurrencesOf(rule, year)
                o.map { it.due } shouldBe o.map { it.due }.sorted()
                if (rule.period == DeadlinePack.MONTH) o.size shouldBe (rule.months?.size ?: 12)
                if (rule.period == DeadlinePack.YEAR) o.size shouldBe 1
            }
        }

    /** The last month of a period text: `2026-03` is March, `2026-Q2` is June, `2026` is December. */
    private fun periodEndMonth(period: String): Int =
        when {
            period.contains("-Q") -> period.substringAfter("-Q").toInt() * 3
            period.contains("-") -> period.substringAfter("-").toInt()
            else -> 12
        }
}
