package bg.taxfiller.work.unit

import bg.taxfiller.work.model.DuePeriod
import bg.taxfiller.work.model.IsoWeeks
import bg.taxfiller.work.model.Recurrence
import bg.taxfiller.work.model.RecurrencePeriods
import bg.taxfiller.work.model.RunningTimer
import bg.taxfiller.work.model.ValidationFailedException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** Calendar arithmetic of recurring work (AF08), ISO weeks and the running timer. Nothing here is tax law. */
class RecurrenceAndWeeksTest {
    @Test
    fun `a recurrence is found by its wire code`() {
        Recurrence.of("monthly") shouldBe Recurrence.MONTHLY
        Recurrence.of("quarterly") shouldBe Recurrence.QUARTERLY
        Recurrence.of("yearly") shouldBe Recurrence.YEARLY
        Recurrence.of("weekly") shouldBe null
        Recurrence.of(null) shouldBe null
    }

    @Test
    fun `a monthly period is a year and a month from 01 to 12`() {
        Recurrence.MONTHLY.fits("2027-01") shouldBe true
        Recurrence.MONTHLY.fits("2027-12") shouldBe true
        Recurrence.MONTHLY.fits("2027-00") shouldBe false
        Recurrence.MONTHLY.fits("2027-13") shouldBe false
        Recurrence.MONTHLY.fits("2027-Q1") shouldBe false
        Recurrence.MONTHLY.fits("2027") shouldBe false
    }

    @Test
    fun `a quarterly period is Q1 to Q4`() {
        Recurrence.QUARTERLY.fits("2027-Q1") shouldBe true
        Recurrence.QUARTERLY.fits("2027-Q4") shouldBe true
        Recurrence.QUARTERLY.fits("2027-Q5") shouldBe false
        Recurrence.QUARTERLY.fits("2027-q1") shouldBe false
        Recurrence.QUARTERLY.fits("2027-03") shouldBe false
    }

    @Test
    fun `a yearly period is four digits`() {
        Recurrence.YEARLY.fits("2027") shouldBe true
        Recurrence.YEARLY.fits("27") shouldBe false
        Recurrence.YEARLY.fits("2027-01") shouldBe false
        Recurrence.YEARLY.fits(" 2027") shouldBe false
    }

    @Test
    fun `monthly periods are twelve, due the given days after the month ends`() {
        val periods = RecurrencePeriods.of(Recurrence.MONTHLY, 2027, 14)
        periods.size shouldBe 12
        periods.first() shouldBe DuePeriod("2027-01", LocalDate.of(2027, 2, 14))
        periods[1] shouldBe DuePeriod("2027-02", LocalDate.of(2027, 3, 14))
        periods.last() shouldBe DuePeriod("2027-12", LocalDate.of(2028, 1, 14))
    }

    @Test
    fun `February ends on the 29th in a leap year`() {
        RecurrencePeriods.of(Recurrence.MONTHLY, 2028, 1)[1].due shouldBe LocalDate.of(2028, 3, 1)
        RecurrencePeriods.of(Recurrence.MONTHLY, 2027, 1)[1].due shouldBe LocalDate.of(2027, 3, 1)
        RecurrencePeriods.of(Recurrence.MONTHLY, 2028, 0)[1].due shouldBe LocalDate.of(2028, 2, 29)
        RecurrencePeriods.of(Recurrence.MONTHLY, 2027, 0)[1].due shouldBe LocalDate.of(2027, 2, 28)
    }

    @Test
    fun `quarterly periods end on the last day of March, June, September and December`() {
        val periods = RecurrencePeriods.of(Recurrence.QUARTERLY, 2027, 0)
        periods.map { it.period } shouldBe listOf("2027-Q1", "2027-Q2", "2027-Q3", "2027-Q4")
        periods.map { it.due } shouldBe
            listOf(LocalDate.of(2027, 3, 31), LocalDate.of(2027, 6, 30), LocalDate.of(2027, 9, 30), LocalDate.of(2027, 12, 31))
    }

    @Test
    fun `a yearly period is due after the year ends`() {
        RecurrencePeriods.of(Recurrence.YEARLY, 2026, 90) shouldBe listOf(DuePeriod("2026", LocalDate.of(2027, 3, 31)))
    }

    @Test
    fun `every period the generator makes fits its own recurrence`() {
        Recurrence.entries.forEach { recurrence ->
            RecurrencePeriods.of(recurrence, 2027, 5).forEach { recurrence.fits(it.period) shouldBe true }
        }
    }

    @Test
    fun `an ISO week of a date belongs to the week based year`() {
        IsoWeeks.of(LocalDate.of(2027, 1, 1)) shouldBe "2026-W53"
        IsoWeeks.of(LocalDate.of(2027, 1, 4)) shouldBe "2027-W01"
        IsoWeeks.of(LocalDate.of(2024, 12, 30)) shouldBe "2025-W01"
        IsoWeeks.of(LocalDate.of(2027, 3, 1)) shouldBe "2027-W09"
    }

    @Test
    fun `the Monday of a week is found, also in a 53 week year`() {
        IsoWeeks.monday("2027-W01", "week") shouldBe LocalDate.of(2027, 1, 4)
        IsoWeeks.monday("2026-W53", "week") shouldBe LocalDate.of(2026, 12, 28)
        IsoWeeks.monday("2027-W09", "week") shouldBe LocalDate.of(2027, 3, 1)
    }

    @Test
    fun `week 53 exists only in a long year`() {
        shouldThrow<ValidationFailedException> { IsoWeeks.monday("2027-W53", "week") }.problems() shouldBe listOf("week" to "invalid")
        shouldThrow<ValidationFailedException> { IsoWeeks.monday("2027-W00", "week") }
        IsoWeeks.monday("2020-W53", "week") shouldBe LocalDate.of(2020, 12, 28)
    }

    @Test
    fun `a malformed week is invalid on the named field`() {
        listOf("2027W01", "2027-W1", "27-W01", "2027-w01", "").forEach {
            shouldThrow<ValidationFailedException> { IsoWeeks.monday(it, "from") }.problems() shouldBe listOf("from" to "invalid")
        }
    }

    @Test
    fun `checked returns a good week, null for none and refuses a bad one`() {
        IsoWeeks.checked("2027-W09", "week") shouldBe "2027-W09"
        IsoWeeks.checked(null, "week") shouldBe null
        shouldThrow<ValidationFailedException> { IsoWeeks.checked("nope", "week") }
    }

    @Test
    fun `a running timer counts what ran before plus this segment`() {
        val start = Instant.parse("2027-03-01T09:00:00Z")
        val timer = RunningTimer("m", null, null, null, true, start, start, 120)
        timer.elapsedSeconds(start.plusSeconds(30)) shouldBe 150
        timer.paused shouldBe false
    }

    @Test
    fun `a paused timer keeps what ran and never goes backwards`() {
        val start = Instant.parse("2027-03-01T09:00:00Z")
        val paused = RunningTimer("m", null, null, null, true, start, null, 300)
        paused.paused shouldBe true
        paused.elapsedSeconds(start.plusSeconds(9_999)) shouldBe 300
        val running = RunningTimer("m", null, null, null, true, start, start, 0)
        running.elapsedSeconds(start.minusSeconds(60)) shouldBe 0
    }

    @Test
    fun `a timer is on the same target when job and task match`() {
        val job = UUID.randomUUID()
        val task = UUID.randomUUID()
        val timer = RunningTimer("m", job, task, null, true, Instant.EPOCH, null, 0)
        timer.sameTarget(job, task) shouldBe true
        timer.sameTarget(job, null) shouldBe false
        timer.sameTarget(UUID.randomUUID(), task) shouldBe false
    }
}
