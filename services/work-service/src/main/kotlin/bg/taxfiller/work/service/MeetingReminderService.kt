package bg.taxfiller.work.service

import bg.taxfiller.work.model.AttendeeKind
import bg.taxfiller.work.model.CalendarMeeting
import bg.taxfiller.work.model.CalendarRules
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.Response
import bg.taxfiller.work.repository.CalendarStore
import java.time.Clock
import java.time.Duration

/**
 * Meeting reminders (AF16, flag `firm.calendar`): a reminder is due when the clock passes `start - minutes` of a
 * scheduled meeting that has not started. [sweep] looks a week ahead in every firm with the flag and, for each due
 * reminder not sent yet, writes one catalogue notice (`notify.requested`, account and meeting ids only: members and
 * contacts each get their own key) to the organiser and the attendees who did not decline. The sent table has one row
 * per meeting, start and minutes, so a repeated sweep sends nothing again and a moved meeting is reminded at its new time.
 */
class MeetingReminderService(
    private val transactions: FirmTransactions,
    private val store: CalendarStore,
    private val invites: MeetingInvites,
    private val flags: FeatureFlags,
    private val clock: Clock,
) {
    /** One pass; returns how many reminders went out. */
    fun sweep(): Int {
        val now = clock.instant()
        val horizon = now.plus(Duration.ofMinutes(CalendarRules.MAX_REMINDER_MINUTES.toLong()))
        val firms = transactions.withoutFirm { store.firmsWithMeetingsBetween(now, horizon) }
        return firms
            .filter { flags.enabled(FeatureFlags.CALENDAR, it.toString(), emptySet()) }
            .sumOf { firm ->
                transactions.inFirm(firm) { store.scheduledBetween(firm, now, horizon).sumOf { remind(it) } }
            }
    }

    private fun remind(meeting: CalendarMeeting): Int {
        val now = clock.instant()
        val due = meeting.reminders.filter { !now.isBefore(meeting.start.minus(Duration.ofMinutes(it.toLong()))) }
        val fresh = due.filter { store.markReminderSent(meeting.firmId, meeting.id, meeting.start, it, now) }
        if (fresh.isEmpty()) return 0
        val people =
            listOf(CalendarRecipient(meeting.organiserId, AttendeeKind.MEMBER)) +
                meeting.attendees.filter { it.response != Response.DECLINED }.map { CalendarRecipient(it.accountId, it.kind) }
        invites.remind(meeting, people)
        return fresh.size
    }
}
