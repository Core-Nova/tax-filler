package bg.taxfiller.work.unit

import bg.taxfiller.work.model.DuePeriod
import bg.taxfiller.work.model.EngagementSubject
import bg.taxfiller.work.model.KnownEngagement
import bg.taxfiller.work.model.RecurrencePeriods
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.util.UUID

class KnownEngagementTest {
    private val subject = EngagementSubject(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID())

    private fun due(
        period: String,
        day: String,
    ) = DuePeriod(period, LocalDate.parse(day))

    @Test
    fun `the last day of a period follows its code`() {
        RecurrencePeriods.lastDay("2028") shouldBe LocalDate.of(2028, 12, 31)
        RecurrencePeriods.lastDay("2028-Q3") shouldBe LocalDate.of(2028, 9, 30)
        RecurrencePeriods.lastDay("2028-02") shouldBe LocalDate.of(2028, 2, 29)
    }

    @Test
    fun `work due before the start is not the engagement's, the year before due after it is`() {
        val engagement = KnownEngagement(subject, startsOn = LocalDate.of(2027, 1, 20))
        engagement.wants(due("2026-12", "2027-01-14")) shouldBe false
        engagement.wants(due("2026-12", "2027-01-20")) shouldBe true
        engagement.wants(due("2026", "2027-06-30")) shouldBe true
    }

    @Test
    fun `an ended engagement keeps the periods over by its end`() {
        val engagement = KnownEngagement(subject, endsOn = LocalDate.of(2027, 2, 28))
        engagement.wants(due("2027-02", "2027-03-14")) shouldBe true
        engagement.wants(due("2027-03", "2027-04-14")) shouldBe false
        engagement.wants(due("2027-Q1", "2027-04-30")) shouldBe false
    }

    @Test
    fun `an engagement for one period gets that period only`() {
        val engagement = KnownEngagement(subject, onlyPeriod = "2026")
        engagement.wants(due("2026", "2027-04-30")) shouldBe true
        engagement.wants(due("2027", "2028-04-30")) shouldBe false
    }
}
