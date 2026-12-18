package bg.taxfiller.notification.service

import bg.taxfiller.messaging.CalendarInviteRequested
import bg.taxfiller.messaging.InviteAttendee
import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.client.RecipientDirectoryUnavailableException
import bg.taxfiller.notification.model.EmailAttachment
import bg.taxfiller.notification.model.EmailRequest
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.repository.PreferenceRepository
import org.slf4j.LoggerFactory
import java.time.Clock
import java.time.DateTimeException
import java.time.ZoneId
import java.util.UUID

/** What became of one meeting invitation command. Codes only. */
enum class CalendarInviteOutcome {
    /** Handed to the e-mail dispatch (sent, or already handled before: the message log decides). */
    DISPATCHED,

    /** `firm.notifications` is off for the firm. */
    FLAG_OFF,

    /** The account has no e-mail address. */
    NO_ADDRESS,

    /** The command is not one this service can write an invitation from. */
    MALFORMED,
}

/**
 * E-mails a meeting invitation, update or cancellation with its `.ics` (AF16). The command (from work-service) names the
 * recipient by account id; the address comes from identity-service at send time ([RecipientDirectory], never stored or
 * logged), the language from the account's notification preferences (Bulgarian when none). The organiser and the
 * recipient are written as `mailto:` when their address is known, everyone else as `urn:uuid:`. Sending goes through
 * [EmailDispatchService], so the message log makes a redelivered command one mail. Replies by mail (iTIP `REPLY`) are not
 * read: the answer is the one-click link in the mail (see the notify contract).
 */
class CalendarInviteService(
    private val flags: FeatureFlags,
    private val directory: RecipientDirectory,
    private val preferences: PreferenceRepository,
    private val ics: IcsWriter,
    private val dispatch: EmailDispatchService,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(CalendarInviteService::class.java)

    /** Throws when identity-service cannot be asked or the provider failed, so the queue delivers the command again. */
    fun handle(command: CalendarInviteRequested): CalendarInviteOutcome {
        val outcome = send(command)
        if (outcome != CalendarInviteOutcome.DISPATCHED) {
            log.info("calendar invite not sent meeting={} outcome={}", command.meetingId, outcome.name.lowercase())
        }
        return outcome
    }

    private fun send(command: CalendarInviteRequested): CalendarInviteOutcome {
        val recipient = runCatching { UUID.fromString(command.recipientId) }.getOrNull() ?: return CalendarInviteOutcome.MALFORMED
        val zone = zoneOf(command.timeZone)
        val valid = zone != null && command.method in METHODS && command.end.isAfter(command.start) && command.title.isNotBlank()
        if (!valid) return CalendarInviteOutcome.MALFORMED
        if (!flags.enabled(FeatureFlags.NOTIFICATIONS, command.firmId)) return CalendarInviteOutcome.FLAG_OFF
        val email =
            directory
                .lookup(recipient)
                .email
                ?.trim()
                ?.takeIf { it.isNotEmpty() } ?: return CalendarInviteOutcome.NO_ADDRESS
        val locale = (preferences.find(recipient)?.locale?.let(TemplateLocale::fromCode) ?: TemplateLocale.BG)
        val attachment = attachment(command, zone!!, recipient, email, locale)
        val cancel = command.method == IcsWriter.CANCEL
        dispatch.handle(
            EmailRequest(
                messageId = command.messageId,
                template = if (cancel) "meeting_cancelled" else "meeting_invite",
                locale = locale.code,
                userId = recipient,
                email = email,
                params = params(command, zone, cancel),
                reason = if (cancel) "calendar.cancelled" else "calendar.invited",
                attachments = listOf(attachment),
            ),
        )
        return CalendarInviteOutcome.DISPATCHED
    }

    private fun params(
        command: CalendarInviteRequested,
        zone: ZoneId,
        cancel: Boolean,
    ): Map<String, String> {
        val date =
            command.start
                .atZone(zone)
                .toLocalDate()
                .toString()
        if (cancel) return mapOf("date" to date, "link" to command.viewLink)
        return mapOf(
            "date" to date,
            "link" to command.viewLink,
            "accept_link" to (command.acceptLink ?: command.viewLink),
            "decline_link" to (command.declineLink ?: command.viewLink),
        )
    }

    private fun attachment(
        command: CalendarInviteRequested,
        zone: ZoneId,
        recipient: UUID,
        recipientEmail: String,
        locale: TemplateLocale,
    ): EmailAttachment {
        val event =
            IcsEvent(
                uid = "${command.meetingId}@calendar.taxfiller",
                method = command.method,
                sequence = command.sequence,
                stamp = clock.instant(),
                start = command.start,
                end = command.end,
                zone = zone,
                summary = command.title.take(MAX_TITLE),
                location = command.location?.take(MAX_PLACE)?.takeIf { it.isNotBlank() },
                url = command.videoUrl?.takeIf { it.startsWith("https://") },
                description = describe(command, locale),
                organiser = IcsParty(organiserUri(command)),
                attendees = command.attendees.map { party(it, recipient, recipientEmail) },
                reminders = command.reminders,
                alarmText = if (locale == TemplateLocale.BG) "Среща" else "Meeting",
            )
        return EmailAttachment(FILE_NAME, "text/calendar; method=${command.method}; charset=UTF-8", ics.write(event))
    }

    private fun describe(
        command: CalendarInviteRequested,
        locale: TemplateLocale,
    ): String {
        val details = if (locale == TemplateLocale.BG) "Подробности" else "Details"
        val video =
            command.videoUrl
                ?.takeIf { it.startsWith("https://") }
                ?.let {
                    "\n" +
                        (if (locale == TemplateLocale.BG) "Видеовръзка" else "Video link") +
                        ": " +
                        it
                }.orEmpty()
        return "$details: ${command.viewLink}$video"
    }

    private fun party(
        attendee: InviteAttendee,
        recipient: UUID,
        recipientEmail: String,
    ): IcsParty {
        val uri = if (attendee.id == recipient.toString()) "mailto:$recipientEmail" else "urn:uuid:${attendee.id}"
        return IcsParty(uri, STATUS[attendee.response] ?: IcsParty.NEEDS_ACTION)
    }

    /** The organiser's address when identity-service gives it now; otherwise the account id, so the invitation still goes out. */
    private fun organiserUri(command: CalendarInviteRequested): String {
        val id = runCatching { UUID.fromString(command.organiserId) }.getOrNull() ?: return "urn:uuid:${command.organiserId}"
        val email =
            try {
                directory
                    .lookup(id)
                    .email
                    ?.trim()
                    ?.takeIf { it.isNotEmpty() }
            } catch (_: RecipientDirectoryUnavailableException) {
                null
            }
        return if (email != null) "mailto:$email" else "urn:uuid:$id"
    }

    private fun zoneOf(id: String): ZoneId? =
        try {
            ZoneId.of(id)
        } catch (_: DateTimeException) {
            null
        }

    private companion object {
        const val FILE_NAME = "invite.ics"
        const val MAX_TITLE = 200
        const val MAX_PLACE = 200
        val METHODS = setOf("REQUEST", IcsWriter.CANCEL)
        val STATUS = mapOf("accepted" to "ACCEPTED", "declined" to "DECLINED", "tentative" to "TENTATIVE")
    }
}
