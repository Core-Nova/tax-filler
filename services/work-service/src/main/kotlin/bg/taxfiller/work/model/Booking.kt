package bg.taxfiller.work.model

import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.UUID

/** Where a team member stands for the client: the lead first, then the backup, then the other assigned members. */
enum class TeamRole(
    val code: String,
    val rank: Int,
) {
    LEAD("lead", 0),
    BACKUP("backup", 1),
    TEAM("team", 2),
}

/** The firm's rules for bookable slots (AF17); [DEFAULT] holds until a partner sets them. */
data class BookingSettings(
    val slotMinutes: Int,
    val bufferMinutes: Int,
    val horizonWeeks: Int,
    val noticeHours: Int,
    val cancelHours: Int,
) {
    companion object {
        val DEFAULT = BookingSettings(slotMinutes = 30, bufferMinutes = 0, horizonWeeks = 4, noticeHours = 24, cancelHours = 24)
    }
}

/** One working interval of a weekday, in minutes from local midnight (Europe/Sofia). [weekday] is the ISO day, 1 Monday to 7 Sunday. */
data class WorkInterval(
    val weekday: Int,
    val startMinute: Int,
    val endMinute: Int,
)

/** A free slot of one member, and the role that member has for the client. */
data class BookingSlot(
    val start: Instant,
    val end: Instant,
    val memberId: String,
    val role: TeamRole,
)

/** A member of a client's team in the order slots are offered: [role] decides, ties by account id. */
data class TeamMember(
    val memberId: String,
    val role: TeamRole,
)

/** A client group's team as practice-service announced it. */
data class ClientTeam(
    val leadId: String?,
    val backupId: String?,
    val memberIds: Set<String>,
) {
    /** Each person once, with the best role they hold. Inactive people are not filtered here. */
    fun members(): List<TeamMember> {
        val roles = linkedMapOf<String, TeamRole>()
        memberIds.forEach { roles[it] = TeamRole.TEAM }
        backupId?.let { roles[it] = TeamRole.BACKUP }
        leadId?.let { roles[it] = TeamRole.LEAD }
        return roles.map { TeamMember(it.key, it.value) }.sortedWith(compareBy({ it.role.rank }, { it.memberId }))
    }
}

/** A booking row: the calendar meeting a contact made out of a free slot. */
data class Booking(
    val id: UUID,
    val firmId: UUID,
    val meetingId: UUID,
    val memberId: String,
    val clientId: UUID,
    val contactId: String,
    val start: Instant,
    val end: Instant,
    val status: String,
    val createdAt: Instant,
) {
    val booked: Boolean get() = status == BookingStatus.BOOKED
}

object BookingStatus {
    const val BOOKED = "booked"
    const val CANCELLED = "cancelled"
}

/** What the planner needs for one member: weekly hours, busy periods and whole days away. */
data class MemberDay(
    val intervals: List<WorkInterval>,
    val busy: List<Pair<Instant, Instant>>,
    val away: Set<LocalDate>,
)

/** The rules of the settings and hours a firm may set; throws [ValidationFailedException]. */
object BookingRules {
    val ZONE: ZoneId = ZoneId.of(CalendarRules.DEFAULT_ZONE)
    const val MAX_INTERVALS_PER_DAY = 4
    const val MAX_ACTIVE_PER_CONTACT = 3
    const val DEFAULT_TITLE = "Среща с клиент"
    const val MAX_TOPIC = 80

    fun settings(value: BookingSettings): BookingSettings {
        range("slotMinutes", value.slotMinutes, 10, 240)
        range("bufferMinutes", value.bufferMinutes, 0, 120)
        range("horizonWeeks", value.horizonWeeks, 1, 12)
        range("noticeHours", value.noticeHours, 0, 168)
        range("cancelHours", value.cancelHours, 0, 168)
        return value
    }

    /** The week's intervals of one member, sorted; empty is allowed (no bookable time). Intervals of a day may not overlap. */
    fun hours(value: List<WorkInterval>): List<WorkInterval> {
        value.forEach {
            range("weekday", it.weekday, 1, 7)
            range("startMinute", it.startMinute, 0, 1439)
            range("endMinute", it.endMinute, 1, 1440)
            if (it.endMinute <= it.startMinute) throw ValidationFailedException("endMinute", "before_start")
        }
        val sorted = value.sortedWith(compareBy({ it.weekday }, { it.startMinute }))
        sorted.groupBy { it.weekday }.values.forEach { day ->
            if (day.size > MAX_INTERVALS_PER_DAY) throw ValidationFailedException("hours", "too_many")
            day.zipWithNext().forEach { (a, b) -> if (b.startMinute < a.endMinute) throw ValidationFailedException("hours", "overlap") }
        }
        return sorted
    }

    fun topic(value: String?): String? {
        val text = value?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        if (text.length > MAX_TOPIC) throw ValidationFailedException("topic", "too_long")
        return text
    }

    private fun range(
        field: String,
        value: Int,
        min: Int,
        max: Int,
    ) {
        if (value < min || value > max) throw ValidationFailedException(field, "out_of_range")
    }
}

/** The range slots may start in: not before [earliest] (now plus the notice), before [latest] (the horizon), read in [zone]. */
data class SlotWindow(
    val earliest: Instant,
    val latest: Instant,
    val zone: ZoneId = BookingRules.ZONE,
)

/**
 * The free slots of one member, computed from facts alone (no clock, no database): the weekly hours in Europe/Sofia, the
 * slot length, a buffer kept clear on both sides of every meeting, the meetings and bookings already there, and the days away.
 *
 * Slots are stepped in real time from the start of each working interval and must end inside it, so a working interval that
 * crosses a clock change (the last Sundays of March and October) is one hour shorter or longer in minutes, never skipped or
 * doubled; a local start that does not exist (the spring gap) moves to the first instant after it. Nothing starts before
 * [earliest] (now plus the notice) or after [latest] (the horizon).
 */
object BookingPlanner {
    fun slots(
        memberId: String,
        role: TeamRole,
        day: MemberDay,
        settings: BookingSettings,
        window: SlotWindow,
    ): List<BookingSlot> {
        val (earliest, latest, zone) = window
        val length = Duration.ofMinutes(settings.slotMinutes.toLong())
        val buffer = Duration.ofMinutes(settings.bufferMinutes.toLong())
        val byWeekday = day.intervals.groupBy { it.weekday }
        val result = mutableListOf<BookingSlot>()
        var date = earliest.atZone(zone).toLocalDate().minusDays(1)
        val last = latest.atZone(zone).toLocalDate().plusDays(1)
        while (!date.isAfter(last)) {
            if (date !in day.away) {
                byWeekday[date.dayOfWeek.value].orEmpty().forEach { interval ->
                    dayInterval(date, interval, zone, length)
                        .filter { fits(it, earliest, latest, day.busy, buffer) }
                        .mapTo(result) { BookingSlot(it.first, it.second, memberId, role) }
                }
            }
            date = date.plusDays(1)
        }
        return result.sortedBy { it.start }
    }

    /** The slot starts and ends of one working interval of [date], stepped in real time. */
    private fun dayInterval(
        date: LocalDate,
        interval: WorkInterval,
        zone: ZoneId,
        length: Duration,
    ): List<Pair<Instant, Instant>> {
        val from = at(date, interval.startMinute, zone)
        val until = at(date, interval.endMinute, zone)
        val out = mutableListOf<Pair<Instant, Instant>>()
        var start = from
        while (!start.plus(length).isAfter(until)) {
            out += start to start.plus(length)
            start = start.plus(length)
        }
        return out
    }

    private fun at(
        date: LocalDate,
        minute: Int,
        zone: ZoneId,
    ): Instant {
        if (minute >= MINUTES_PER_DAY) return ZonedDateTime.of(date.plusDays(1), LocalTime.MIDNIGHT, zone).toInstant()
        return ZonedDateTime.of(date, LocalTime.of(minute / 60, minute % 60), zone).toInstant()
    }

    private fun fits(
        slot: Pair<Instant, Instant>,
        earliest: Instant,
        latest: Instant,
        busy: List<Pair<Instant, Instant>>,
        buffer: Duration,
    ): Boolean {
        if (slot.first.isBefore(earliest) || !slot.first.isBefore(latest)) return false
        val from = slot.first.minus(buffer)
        val to = slot.second.plus(buffer)
        return busy.none { it.first.isBefore(to) && it.second.isAfter(from) }
    }

    private const val MINUTES_PER_DAY = 1440
}

/** The free slots offered to a contact, with the rules they were made under. */
data class OfferedSlots(
    val settings: BookingSettings,
    val slots: List<BookingSlot>,
)

/** A booking as its contact sees it; [changeUntil] is the last moment they may cancel or move it. */
data class BookingView(
    val booking: Booking,
    val changeUntil: Instant,
    val canChange: Boolean,
)

/** The firm's booking rules and the members' weekly hours, as the firm reads them. */
data class BookingSetup(
    val settings: BookingSettings,
    val custom: Boolean,
    val hours: Map<String, List<WorkInterval>>,
)
