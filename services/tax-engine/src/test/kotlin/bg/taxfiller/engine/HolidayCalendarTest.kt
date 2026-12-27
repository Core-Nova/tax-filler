package bg.taxfiller.engine

import bg.taxfiller.engine.rules.DeadlineCalendar
import bg.taxfiller.engine.rules.DeadlinePack
import bg.taxfiller.engine.rules.HolidayCalendar
import bg.taxfiller.engine.rules.PackPaths
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.comparables.shouldBeGreaterThanOrEqualTo
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import java.time.LocalDate
import java.time.YearMonth

/** TX02: the working days of `holidays.yaml` against the published calendars, and the terms that move by them. */
class HolidayCalendarTest {
    private val calendar = HolidayCalendar.load(PackPaths.of(2026))
    private val pack = DeadlinePack.load(PackPaths.of(2026))

    private fun day(text: String) = LocalDate.parse(text)

    private fun workingDays(year: Int): List<Int> =
        (1..12).map { m -> YearMonth.of(year, m).let { ym -> (1..ym.lengthOfMonth()).count { calendar.isWorkingDay(ym.atDay(it)) } } }

    /** The dates an entity really has for [key] in 2026, by period. */
    private fun effective(key: String): Map<String, String> =
        DeadlineCalendar.occurrences(pack).filter { it.rule.key == key }.associate {
            it.period to DeadlineCalendar.effective(it.due, it.rule.moves, calendar).toString()
        }

    @Test
    fun `the working days of every month equal the published calendars of 2026 and 2027`() {
        workingDays(2026) shouldContainExactly listOf(20, 20, 21, 20, 18, 22, 23, 21, 20, 22, 21, 20)
        workingDays(2027) shouldContainExactly listOf(20, 20, 22, 21, 17, 22, 22, 22, 20, 21, 22, 20)
    }

    @ParameterizedTest
    @CsvSource("2024,2024-05-05", "2025,2025-04-20", "2026,2026-04-12", "2027,2027-05-02", "2028,2028-04-16", "2100,2100-05-02")
    fun `orthodox Easter`(
        year: Int,
        sunday: String,
    ) {
        HolidayCalendar.orthodoxEaster(year) shouldBe day(sunday)
    }

    @Test
    fun `30 April 2027 is Good Friday, so the annual return falls due on 5 May 2027`() {
        // 1 May is a Saturday, 2 May Easter, 3 May Easter Monday, 4 May replaces 1 May
        calendar.nextWorkingDay(day("2027-04-30")) shouldBe day("2027-05-05")
        effective("annual_personal_return") shouldBe mapOf("2026" to "2027-05-05")
    }

    @Test
    fun `VAT returns of 2026 move off weekends, a one stop shop return does not`() {
        val vat = effective("vat_return_monthly")
        vat["2026-01"] shouldBe "2026-02-16"
        vat["2026-02"] shouldBe "2026-03-16"
        vat["2026-03"] shouldBe "2026-04-14"
        vat["2026-05"] shouldBe "2026-06-15"
        vat["2026-10"] shouldBe "2026-11-16"
        effective("oss_return_quarterly") shouldBe
            mapOf("2026-Q1" to "2026-04-30", "2026-Q2" to "2026-07-31", "2026-Q3" to "2026-10-31", "2026-Q4" to "2027-01-31")
    }

    @Test
    fun `a holiday on a weekend is replaced by the next free working day, Easter is not`() {
        // 5 and 6 September 2026: the 6th is a Sunday, so Monday the 7th is off
        calendar.isWorkingDay(day("2026-09-07")) shouldBe false
        // 26 December 2026 is a Saturday, 25 and 24 are off, Monday the 28th replaces it
        calendar.holidays(2026) shouldContainAll listOf(day("2026-12-24"), day("2026-12-25"), day("2026-12-28"))
        calendar.isWorkingDay(day("2026-12-29")) shouldBe true
        // 25 and 26 December 2027 are a Saturday and a Sunday: two days replace them
        calendar.holidays(2027) shouldContainAll listOf(day("2027-12-27"), day("2027-12-28"))
        // Easter Sunday 2026 is replaced by nothing after Easter Monday
        calendar.isWorkingDay(day("2026-04-14")) shouldBe true
        calendar.holidays(2026) shouldNotContain day("2026-11-01")
    }

    @Test
    fun `working days are counted after the event`() {
        calendar.plusWorkingDays(day("2026-04-09"), 1) shouldBe day("2026-04-14")
        calendar.plusWorkingDays(day("2026-12-23"), 3) shouldBe day("2026-12-31")
    }

    @Test
    fun `the next working day is never earlier and always a working day, for a century`() {
        generateSequence(day("2000-01-01")) { it.plusDays(1) }.takeWhile { it.year < 2100 }.forEach {
            val next = calendar.nextWorkingDay(it)
            next shouldBeGreaterThanOrEqualTo it
            calendar.isWorkingDay(next) shouldBe true
        }
    }

    @Test
    fun `a calendar without a working day or with an unknown church is refused`() {
        val yaml = "legalRef: a\nshiftRef: b\nweekend: [%s]\nfixed: []\neaster: { church: %s, days: [0], name: { bg: 'в', en: 'e' } }"
        val week = "monday, tuesday, wednesday, thursday, friday, saturday, sunday"
        shouldThrow<IllegalArgumentException> { HolidayCalendar.parse(yaml.format(week, "orthodox")) }
        shouldThrow<IllegalArgumentException> { HolidayCalendar.parse(yaml.format("sunday", "other")) }
        HolidayCalendar.parse(yaml.format("sunday", "orthodox")).isWorkingDay(day("2027-05-01")) shouldBe true
    }
}
