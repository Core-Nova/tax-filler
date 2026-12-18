package bg.taxfiller.work

import bg.taxfiller.work.model.BookingPlanner
import bg.taxfiller.work.model.BookingRules
import bg.taxfiller.work.model.BookingSettings
import bg.taxfiller.work.model.ClientTeam
import bg.taxfiller.work.model.MemberDay
import bg.taxfiller.work.model.SlotWindow
import bg.taxfiller.work.model.TeamRole
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.model.WorkInterval
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate

/** AF17: the free slots of a member from weekly hours, meetings, buffers, days away, the notice, the horizon and clock changes. */
class BookingPlannerTest {
    private val weekdays = (1..5).map { WorkInterval(it, 9 * 60, 12 * 60) }
    private val hour = BookingSettings(slotMinutes = 60, bufferMinutes = 0, horizonWeeks = 12, noticeHours = 0, cancelHours = 24)

    private fun slots(
        day: MemberDay,
        settings: BookingSettings = hour,
        from: String = "2027-01-01T00:00:00Z",
        to: String = "2027-01-09T00:00:00Z",
    ) = BookingPlanner
        .slots(
            "m",
            TeamRole.LEAD,
            day,
            settings,
            SlotWindow(Instant.parse(from), Instant.parse(to)),
        ).map { it.start.toString() }

    @Test
    fun `slots are stepped from the start of each working interval and end inside it, on working days only`() {
        // 2027-01-04 is a Monday; Sofia is UTC+2 in January
        val found = slots(MemberDay(weekdays, emptyList(), emptySet()), from = "2027-01-04T00:00:00Z", to = "2027-01-06T00:00:00Z")
        found shouldContainExactly
            listOf(
                "2027-01-04T07:00:00Z",
                "2027-01-04T08:00:00Z",
                "2027-01-04T09:00:00Z",
                "2027-01-05T07:00:00Z",
                "2027-01-05T08:00:00Z",
                "2027-01-05T09:00:00Z",
            )
        slots(MemberDay(weekdays, emptyList(), emptySet()), from = "2027-01-02T00:00:00Z", to = "2027-01-03T23:00:00Z").shouldBeEmpty()
        slots(
            MemberDay(weekdays, emptyList(), emptySet()),
            BookingSettings(45, 0, 12, 0, 24),
            "2027-01-04T00:00:00Z",
            "2027-01-04T23:00:00Z",
        ) shouldContainExactly
            listOf("2027-01-04T07:00:00Z", "2027-01-04T07:45:00Z", "2027-01-04T08:30:00Z", "2027-01-04T09:15:00Z")
    }

    @Test
    fun `a meeting takes its slots and the buffer keeps the neighbours clear on both sides`() {
        val meeting = Instant.parse("2027-01-04T08:00:00Z") to Instant.parse("2027-01-04T09:00:00Z")
        val day = MemberDay(weekdays, listOf(meeting), emptySet())
        slots(day, from = "2027-01-04T00:00:00Z", to = "2027-01-04T23:00:00Z") shouldContainExactly
            listOf("2027-01-04T07:00:00Z", "2027-01-04T09:00:00Z")
        // slots that merely touch the meeting stay without a buffer, but go with one
        slots(day, hour.copy(bufferMinutes = 15), "2027-01-04T00:00:00Z", "2027-01-04T23:00:00Z").shouldBeEmpty()
    }

    @Test
    fun `days away give nothing and the notice and the horizon bound the offer`() {
        val away = MemberDay(weekdays, emptyList(), setOf(LocalDate.parse("2027-01-04")))
        slots(away, from = "2027-01-04T00:00:00Z", to = "2027-01-05T23:00:00Z").map { it.take(10) }.distinct() shouldContainExactly
            listOf("2027-01-05")
        // nothing before `earliest`, nothing from `latest` on
        slots(MemberDay(weekdays, emptyList(), emptySet()), from = "2027-01-04T08:00:00Z", to = "2027-01-04T09:00:00Z") shouldContainExactly
            listOf("2027-01-04T08:00:00Z")
    }

    @Test
    fun `the week the clocks go forward keeps 09 00 at 09 00 local time`() {
        // Sunday 2027-03-28: Sofia moves from UTC+2 to UTC+3 at 03:00
        val day = MemberDay(weekdays, emptyList(), emptySet())
        val found = slots(day, hour.copy(slotMinutes = 180), "2027-03-22T00:00:00Z", "2027-04-02T00:00:00Z")
        found.filter { it.startsWith("2027-03-26") || it.startsWith("2027-03-29") } shouldContainExactly
            listOf("2027-03-26T07:00:00Z", "2027-03-29T06:00:00Z")
    }

    @Test
    fun `a working interval across the spring gap is three real hours and across the autumn overlap five`() {
        val sunday = listOf(WorkInterval(7, 60, 5 * 60))
        slots(MemberDay(sunday, emptyList(), emptySet()), from = "2027-03-27T00:00:00Z", to = "2027-03-29T00:00:00Z") shouldContainExactly
            listOf("2027-03-27T23:00:00Z", "2027-03-28T00:00:00Z", "2027-03-28T01:00:00Z")
        slots(MemberDay(sunday, emptyList(), emptySet()), from = "2026-10-24T00:00:00Z", to = "2026-10-26T00:00:00Z") shouldContainExactly
            listOf("2026-10-24T22:00:00Z", "2026-10-24T23:00:00Z", "2026-10-25T00:00:00Z", "2026-10-25T01:00:00Z", "2026-10-25T02:00:00Z")
    }

    @Test
    fun `a team order puts the lead before the backup before the others`() {
        val team = ClientTeam("lead", "backup", setOf("lead", "x", "backup", "a"))
        team.members().map { it.memberId to it.role.code } shouldContainExactly
            listOf("lead" to "lead", "backup" to "backup", "a" to "team", "x" to "team")
    }

    @Test
    fun `hours and settings are checked`() {
        BookingRules.hours(listOf(WorkInterval(1, 540, 720), WorkInterval(1, 780, 1020))).size shouldBe 2
        listOf(
            listOf(WorkInterval(1, 540, 720), WorkInterval(1, 700, 900)),
            listOf(WorkInterval(1, 600, 600)),
            listOf(WorkInterval(8, 600, 700)),
        ).forEach { hours -> shouldThrow<ValidationFailedException> { BookingRules.hours(hours) } }
        shouldThrow<ValidationFailedException> { BookingRules.settings(BookingSettings(5, 0, 4, 24, 24)) }
        BookingRules.settings(BookingSettings.DEFAULT) shouldBe BookingSettings.DEFAULT
    }
}
