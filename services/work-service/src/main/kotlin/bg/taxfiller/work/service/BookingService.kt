package bg.taxfiller.work.service

import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.model.AttendeeKind
import bg.taxfiller.work.model.Booking
import bg.taxfiller.work.model.BookingPlanner
import bg.taxfiller.work.model.BookingRules
import bg.taxfiller.work.model.BookingSettings
import bg.taxfiller.work.model.BookingSlot
import bg.taxfiller.work.model.BookingStatus
import bg.taxfiller.work.model.BookingView
import bg.taxfiller.work.model.CalendarMeeting
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.ClientTeam
import bg.taxfiller.work.model.MeetingAttendee
import bg.taxfiller.work.model.MeetingStatus
import bg.taxfiller.work.model.MemberDay
import bg.taxfiller.work.model.OfferedSlots
import bg.taxfiller.work.model.Response
import bg.taxfiller.work.model.SlotWindow
import bg.taxfiller.work.model.TeamMember
import bg.taxfiller.work.repository.BookingStore
import bg.taxfiller.work.repository.CalendarStore
import bg.taxfiller.work.repository.CalendarViewer
import bg.taxfiller.work.repository.MemberCalendar
import org.springframework.dao.DuplicateKeyException
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** The slot a contact picked: one member's start. */
private data class SlotPick(
    val memberId: String,
    val start: Instant,
)

/** What booking reads and writes: its own tables, the calendar's, the members and the invitations. */
class BookingParts(
    val store: BookingStore,
    val calendar: CalendarStore,
    val members: MemberCalendar,
    val invites: MeetingInvites,
)

/**
 * The client booking link (AF17, flags `firm.booking` and `firm.calendar`): a portal contact picks a free slot of the client's
 * team and the booking becomes an AF16 calendar meeting (the chosen member organises, the contact is the attendee, the `.ics`
 * invitation goes out as for any meeting). Free time of a member = their weekly hours (Europe/Sofia) in slots of the firm's
 * length, minus meetings and bookings (with the buffer on both sides), minus days away, from the notice to the horizon. The
 * contact needs a portal access on the client (404 otherwise, the same as an unknown client); the member must be on the
 * client's team and active. Bookings of one member's time are ordered by a transaction lock, so two contacts racing for one
 * slot get one booking and a 409 `slot_unavailable`; a unique index backs it. The contact cancels or moves a booking until
 * the firm's `cancelHours` before it (409 `too_late`) and has at most [BookingRules.MAX_ACTIVE_PER_CONTACT] bookings ahead (409
 * `too_many`). The title is the contact's topic or a fixed word, never a name; no event is written beyond the invitations.
 */
class BookingService(
    private val transactions: FirmTransactions,
    private val parts: BookingParts,
    private val clock: Clock,
) {
    private val store get() = parts.store

    fun slots(
        caller: Caller,
        clientId: UUID,
        from: LocalDate?,
        to: LocalDate?,
    ): OfferedSlots =
        transactions.inFirm(caller.firmId) {
            requireAccess(caller, clientId)
            val settings = store.settings(caller.firmId) ?: BookingSettings.DEFAULT
            val team = activeTeam(caller.firmId, clientId)
            val window = Window.of(clock.instant(), settings, from, to)
            val found = team.flatMap { planned(caller.firmId, it, settings, window, null) }
            OfferedSlots(settings, found.sortedWith(compareBy({ it.start }, { it.role.rank }, { it.memberId })))
        }

    fun book(
        caller: Caller,
        clientId: UUID,
        memberId: String,
        start: Instant,
        topic: String?,
    ): BookingView {
        val title = BookingRules.topic(topic) ?: BookingRules.DEFAULT_TITLE
        try {
            return transactions.inFirm(caller.firmId) {
                requireAccess(caller, clientId)
                val now = clock.instant()
                if (store.upcomingOf(caller.firmId, caller.sub, null, now).size >= BookingRules.MAX_ACTIVE_PER_CONTACT) {
                    throw ConflictException("too_many")
                }
                val settings = store.settings(caller.firmId) ?: BookingSettings.DEFAULT
                val slot = freeSlot(caller.firmId, clientId, SlotPick(memberId, start), settings, null)
                val meeting = meetingOf(caller, clientId, slot, title, now)
                parts.calendar.insert(meeting)
                val booking =
                    Booking(
                        UUID.randomUUID(),
                        caller.firmId,
                        meeting.id,
                        memberId,
                        clientId,
                        caller.sub,
                        slot.start,
                        slot.end,
                        BookingStatus.BOOKED,
                        now,
                    )
                store.insert(booking)
                parts.invites.invite(meeting, meeting.attendees.map { it.accountId })
                view(booking, settings, now)
            }
        } catch (_: DuplicateKeyException) {
            throw ConflictException("slot_unavailable")
        }
    }

    fun reschedule(
        caller: Caller,
        id: UUID,
        memberId: String,
        start: Instant,
    ): BookingView {
        try {
            return transactions.inFirm(caller.firmId) {
                val now = clock.instant()
                val settings = store.settings(caller.firmId) ?: BookingSettings.DEFAULT
                val booking = own(caller, id)
                if (!booking.booked) throw ConflictException("cancelled")
                requireChangeable(booking, settings, now)
                if (booking.memberId == memberId && booking.start == start) return@inFirm view(booking, settings, now)
                val slot = freeSlot(caller.firmId, booking.clientId, SlotPick(memberId, start), settings, booking.meetingId)
                val before = parts.calendar.find(caller.firmId, booking.meetingId, true) ?: throw NotFoundException()
                val after =
                    before.copy(
                        organiserId = memberId,
                        start = slot.start,
                        end = slot.end,
                        sequence = before.sequence + 1,
                        version = before.version + 1,
                        attendees = before.attendees.map { it.copy(response = Response.ACCEPTED, respondedAt = now) },
                        updatedAt = now,
                    )
                parts.calendar.save(after)
                store.reschedule(caller.firmId, booking.id, slot, now)
                parts.invites.invite(after, after.attendees.map { it.accountId })
                view(booking.copy(memberId = memberId, start = slot.start, end = slot.end), settings, now)
            }
        } catch (_: DuplicateKeyException) {
            throw ConflictException("slot_unavailable")
        }
    }

    fun cancel(
        caller: Caller,
        id: UUID,
    ): BookingView =
        transactions.inFirm(caller.firmId) {
            val now = clock.instant()
            val settings = store.settings(caller.firmId) ?: BookingSettings.DEFAULT
            val booking = own(caller, id)
            if (!booking.booked) return@inFirm view(booking, settings, now)
            requireChangeable(booking, settings, now)
            val before = parts.calendar.find(caller.firmId, booking.meetingId, true) ?: throw NotFoundException()
            val after =
                before.copy(status = MeetingStatus.CANCELLED, sequence = before.sequence + 1, version = before.version + 1, updatedAt = now)
            parts.calendar.save(after)
            store.cancel(caller.firmId, booking.id, now)
            parts.invites.cancel(after, after.attendees.map { it.accountId })
            view(booking.copy(status = BookingStatus.CANCELLED), settings, now)
        }

    /** The contact's own bookings still ahead (of [clientId] when given), earliest first. */
    fun upcoming(
        caller: Caller,
        clientId: UUID?,
    ): List<BookingView> =
        transactions.inFirm(caller.firmId) {
            if (clientId != null) requireAccess(caller, clientId)
            val now = clock.instant()
            val settings = store.settings(caller.firmId) ?: BookingSettings.DEFAULT
            store.upcomingOf(caller.firmId, caller.sub, clientId, now).map { view(it, settings, now) }
        }

    private fun view(
        booking: Booking,
        settings: BookingSettings,
        now: Instant,
    ): BookingView {
        val until = booking.start.minus(Duration.ofHours(settings.cancelHours.toLong()))
        return BookingView(booking, until, booking.booked && !now.isAfter(until))
    }

    private fun requireChangeable(
        booking: Booking,
        settings: BookingSettings,
        now: Instant,
    ) {
        if (!view(booking, settings, now).canChange) throw ConflictException("too_late")
    }

    /** A booking of the caller (404 for anyone else's: it is as if it did not exist). */
    private fun own(
        caller: Caller,
        id: UUID,
    ): Booking {
        val found = store.find(caller.firmId, id, true) ?: throw NotFoundException()
        if (found.contactId != caller.sub) throw NotFoundException()
        return found
    }

    private fun requireAccess(
        caller: Caller,
        clientId: UUID,
    ) {
        if (!store.hasPortalAccess(caller.firmId, caller.sub, clientId)) throw NotFoundException()
    }

    /** The client's team that can be booked now: assigned and active in the firm. */
    private fun activeTeam(
        firmId: UUID,
        clientId: UUID,
    ): List<TeamMember> {
        val team = store.team(firmId, clientId) ?: ClientTeam(null, null, emptySet())
        val active = parts.members.activeMembers(firmId).toSet()
        return team.members().filter { it.memberId in active }
    }

    /** The slot of [memberId] that starts at [start], after the member's time is locked; 409 `slot_unavailable` when it is not free. */
    private fun freeSlot(
        firmId: UUID,
        clientId: UUID,
        pick: SlotPick,
        settings: BookingSettings,
        ignoring: UUID?,
    ): BookingSlot {
        val member =
            activeTeam(firmId, clientId).firstOrNull { it.memberId == pick.memberId } ?: throw ConflictException("slot_unavailable")
        store.lockMember(firmId, pick.memberId)
        val day = pick.start.atZone(BookingRules.ZONE).toLocalDate()
        val window = Window.of(clock.instant(), settings, day, day)
        return planned(firmId, member, settings, window, ignoring).firstOrNull { it.start == pick.start }
            ?: throw ConflictException("slot_unavailable")
    }

    private fun planned(
        firmId: UUID,
        member: TeamMember,
        settings: BookingSettings,
        window: Window,
        ignoring: UUID?,
    ): List<BookingSlot> {
        val intervals = store.hoursOf(firmId, listOf(member.memberId))[member.memberId].orEmpty()
        if (intervals.isEmpty() || window.isEmpty) return emptyList()
        val busy =
            parts.calendar
                .between(firmId, window.from.minus(DAY), window.to.plus(DAY), EVERYONE, member.memberId)
                .filter { it.status == MeetingStatus.SCHEDULED && it.id != ignoring && !declinedBy(it, member.memberId) }
                .map { it.start to it.end }
        val away = awayDays(firmId, member.memberId, window)
        return BookingPlanner.slots(
            member.memberId,
            member.role,
            MemberDay(intervals, busy, away),
            settings,
            SlotWindow(window.from, window.to),
        )
    }

    private fun declinedBy(
        meeting: CalendarMeeting,
        member: String,
    ): Boolean = meeting.attendee(member)?.response == Response.DECLINED

    private fun awayDays(
        firmId: UUID,
        member: String,
        window: Window,
    ): Set<LocalDate> {
        val zone: ZoneId = BookingRules.ZONE
        val first = window.from.atZone(zone).toLocalDate()
        val last = window.to.atZone(zone).toLocalDate()
        return parts.members
            .absences(firmId, first, last)
            .filter { it.first == member }
            .flatMap { (_, row) -> generateSequence(row.fromDate) { it.plusDays(1) }.takeWhile { !it.isAfter(row.toDate) }.toList() }
            .toSet()
    }

    private fun meetingOf(
        caller: Caller,
        clientId: UUID,
        slot: BookingSlot,
        title: String,
        now: Instant,
    ) = CalendarMeeting(
        id = UUID.randomUUID(),
        firmId = caller.firmId,
        organiserId = slot.memberId,
        clientId = clientId,
        title = title,
        start = slot.start,
        end = slot.end,
        timeZone = BookingRules.ZONE.id,
        location = null,
        videoUrl = null,
        reminders = REMINDERS,
        status = MeetingStatus.SCHEDULED,
        sequence = 0,
        version = 1,
        attendees = listOf(MeetingAttendee(caller.sub, AttendeeKind.CONTACT, Response.ACCEPTED, now)),
        createdAt = now,
        updatedAt = now,
    )

    /** The range slots may start in: from the notice to the horizon, narrowed to the days asked for. */
    private class Window(
        val from: Instant,
        val to: Instant,
    ) {
        val isEmpty: Boolean get() = !to.isAfter(from)

        companion object {
            fun of(
                now: Instant,
                settings: BookingSettings,
                first: LocalDate?,
                last: LocalDate?,
            ): Window {
                val earliest = now.plus(Duration.ofHours(settings.noticeHours.toLong()))
                val latest = now.plus(Duration.ofDays(settings.horizonWeeks * DAYS_PER_WEEK))
                val from = first?.atStartOfDay(BookingRules.ZONE)?.toInstant()?.let { maxOf(it, earliest) } ?: earliest
                val to =
                    last
                        ?.plusDays(1)
                        ?.atStartOfDay(BookingRules.ZONE)
                        ?.toInstant()
                        ?.let { minOf(it, latest) } ?: latest
                return Window(from, to)
            }
        }
    }

    private companion object {
        val DAY: Duration = Duration.ofDays(1)
        val REMINDERS = listOf(60, 1440)
        val EVERYONE = CalendarViewer("", true)
        const val DAYS_PER_WEEK = 7L
    }
}
