package bg.taxfiller.messaging

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** The `notify.email.requested` command: the only way a service asks for an email to be sent. */
object NotifyContract {
    const val STREAM = "NOTIFY"
    const val EMAIL_REQUESTED = "notify.email.requested"

    /** The firm services' command: notify members or portal contacts by event key (AX01; the handler is a later item). */
    const val REQUESTED = "notify.requested"

    /** AF16: a meeting invitation, update or cancellation with its `.ics`, built and sent by notification-service. */
    const val CALENDAR_INVITE = "notify.calendar_invite.requested"
    val RETENTION: Duration = Duration.ofHours(24)

    val streamSpec = StreamSpec(STREAM, listOf("notify.>"), RETENTION)
}

/** Who gets the email. The address is needed to deliver; notification-service never stores it. */
data class EmailRecipient(
    val userId: UUID,
    val email: String,
)

/**
 * Payload of `notify.email.requested`. [params] carries only what the template lists as allowed:
 * links, first names and dates, never amounts, identifiers or tax data.
 */
data class EmailRequested(
    val messageId: String,
    val template: String,
    val locale: String,
    val recipient: EmailRecipient,
    val params: Map<String, String>,
    val reason: String,
)

/** The codes of `NotifyRequested.recipientAudience` (V27): who all the recipients of one command are. */
object RecipientAudience {
    /** A firm member. */
    const val MEMBER = "member"

    /** A client's portal contact. */
    const val CONTACT = "contact"
}

/**
 * Payload of the command `notify.requested`: notify [recipientIds] (account ids) by [eventKey] (a template or rule
 * code). [refs] holds ids only, never a name, a title or an amount. [recipientAudience] (V27, optional: [RecipientAudience]
 * `member` or `contact`, one value for every recipient; a command that reaches both is two commands) lets
 * notification-service check the key's audience; it is left out of the JSON when null.
 */
data class NotifyRequested(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val eventKey: String,
    val recipientIds: List<String>,
    val refs: Map<String, String>,
    @get:JsonInclude(JsonInclude.Include.NON_NULL)
    val recipientAudience: String? = null,
)

/** One invited person as the invitation lists them: the account id and the answer so far (`needs_action`, `accepted`, `declined`, `tentative`). */
data class InviteAttendee(
    val id: String,
    val response: String,
)

/**
 * Payload of the command `notify.calendar_invite.requested` (AF16): work-service asks notification-service to tell
 * [recipientId] (an account id) about a meeting. [method] is `REQUEST` (a new or changed meeting, [sequence] bumped on
 * every change) or `CANCEL`. No address travels: notification-service looks it up at send time and writes the `.ics`.
 * The command does carry the [title] (the invitation cannot do without it) and lives 24 hours on the NOTIFY stream;
 * it is never logged and never put in an event. [acceptLink] and [declineLink] are the signed one-click answers.
 */
data class CalendarInviteRequested(
    val messageId: String,
    val firmId: String,
    val meetingId: String,
    val recipientId: String,
    val method: String,
    val sequence: Int,
    val title: String,
    val start: Instant,
    val end: Instant,
    val timeZone: String,
    val location: String?,
    val videoUrl: String?,
    val organiserId: String,
    val attendees: List<InviteAttendee>,
    val reminders: List<Int>,
    val viewLink: String,
    val acceptLink: String?,
    val declineLink: String?,
)
