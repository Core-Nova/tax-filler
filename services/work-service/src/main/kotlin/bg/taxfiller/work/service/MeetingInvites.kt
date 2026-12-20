package bg.taxfiller.work.service

import bg.taxfiller.messaging.CalendarInviteRequested
import bg.taxfiller.messaging.InviteAttendee
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.NotifyRequested
import bg.taxfiller.messaging.OutboxWriter
import bg.taxfiller.messaging.RecipientAudience
import bg.taxfiller.work.model.AttendeeKind
import bg.taxfiller.work.model.CalendarMeeting
import bg.taxfiller.work.model.Response
import com.fasterxml.jackson.databind.ObjectMapper
import java.security.MessageDigest
import java.time.Clock
import java.time.Duration
import java.util.UUID

/** Where the web app lives (the links in mail), as configured: no trailing slash. */
data class CalendarLinks(
    val webBase: String,
) {
    fun view(kind: AttendeeKind): String = webBase + if (kind == AttendeeKind.CONTACT) "/portal" else "/firm/calendar"

    fun respond(token: String): String = "$webBase/calendar/respond?token=$token"
}

/**
 * What the calendar asks of notification-service, written to the outbox in the transaction of the change (so a rolled-back
 * change tells nobody): the invitation, update or cancellation of a meeting for each attendee
 * (`notify.calendar_invite.requested`, which carries the title for the `.ics` and no address) and the reminders
 * (`notify.requested`, account and meeting ids only). Invitations are idempotent by meeting, recipient, version and method.
 */
class MeetingInvites(
    private val outbox: OutboxWriter,
    private val tokens: RsvpTokens,
    private val links: CalendarLinks,
    private val json: ObjectMapper,
    private val clock: Clock,
) {
    /** `METHOD:REQUEST` (new or changed) to [recipients]; each gets its own accept and decline links when keys are set. */
    fun invite(
        meeting: CalendarMeeting,
        recipients: List<String>,
    ) = recipients.forEach { send(meeting, it, METHOD_REQUEST) }

    /** `METHOD:CANCEL` to [recipients]: the meeting is cancelled, or they were taken off it. */
    fun cancel(
        meeting: CalendarMeeting,
        recipients: List<String>,
    ) = recipients.forEach { send(meeting, it, METHOD_CANCEL) }

    private fun send(
        meeting: CalendarMeeting,
        recipient: String,
        method: String,
    ) {
        val kind = meeting.attendee(recipient)?.kind ?: AttendeeKind.MEMBER
        val request = method == METHOD_REQUEST
        val command =
            CalendarInviteRequested(
                messageId = messageId(meeting, recipient, method),
                firmId = meeting.firmId.toString(),
                meetingId = meeting.id.toString(),
                recipientId = recipient,
                method = method,
                sequence = meeting.sequence,
                title = meeting.title,
                start = meeting.start,
                end = meeting.end,
                timeZone = meeting.timeZone,
                location = meeting.location,
                videoUrl = meeting.videoUrl,
                organiserId = meeting.organiserId,
                attendees = meeting.attendees.map { InviteAttendee(it.accountId, it.response.code) },
                reminders = meeting.reminders,
                viewLink = links.view(kind),
                acceptLink = if (request) answerLink(meeting, recipient, Response.ACCEPTED) else null,
                declineLink = if (request) answerLink(meeting, recipient, Response.DECLINED) else null,
            )
        outbox.add(UUID.randomUUID(), NotifyContract.CALENDAR_INVITE, json.writeValueAsString(command), clock.instant())
    }

    private fun answerLink(
        meeting: CalendarMeeting,
        recipient: String,
        response: Response,
    ): String? {
        if (!tokens.available) return null
        val expires = meeting.end.plus(LINK_GRACE)
        val claims = RsvpClaims(meeting.firmId, meeting.id, recipient, response, meeting.sequence, expires, UUID.randomUUID())
        return links.respond(tokens.issue(claims))
    }

    /** The reminder of [meeting]: members and contacts get their own catalogue key, ids only. */
    fun remind(
        meeting: CalendarMeeting,
        recipients: List<CalendarRecipient>,
    ) {
        recipients
            .groupBy({ it.kind }, { it.accountId })
            .forEach { (kind, ids) ->
                val contact = kind == AttendeeKind.CONTACT
                val key = if (contact) REMINDER_CONTACT else REMINDER_MEMBER
                val id = UUID.randomUUID()
                val command =
                    NotifyRequested(
                        id,
                        clock.instant(),
                        meeting.firmId,
                        null,
                        key,
                        ids.sorted(),
                        mapOf("meetingId" to meeting.id.toString()),
                        if (contact) RecipientAudience.CONTACT else RecipientAudience.MEMBER,
                    )
                outbox.add(id, NotifyContract.REQUESTED, json.writeValueAsString(command), clock.instant())
            }
    }

    private fun messageId(
        meeting: CalendarMeeting,
        recipient: String,
        method: String,
    ): String {
        val digest = MessageDigest.getInstance("SHA-256").digest("${meeting.id}|$recipient|${meeting.version}|$method".toByteArray())
        return "mi-" + digest.joinToString("") { "%02x".format(it) }.take(HASH_CHARS)
    }

    companion object {
        const val METHOD_REQUEST = "REQUEST"
        const val METHOD_CANCEL = "CANCEL"
        const val REMINDER_MEMBER = "work.meeting.reminder"
        const val REMINDER_CONTACT = "work.meeting.reminder_contact"
        private const val HASH_CHARS = 32
        private val LINK_GRACE: Duration = Duration.ofDays(1)
    }
}

/** An account to remind, and whether it is a member or a contact (each has its own notice). */
data class CalendarRecipient(
    val accountId: String,
    val kind: AttendeeKind,
)
