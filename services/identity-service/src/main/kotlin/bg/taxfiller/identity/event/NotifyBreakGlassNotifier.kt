package bg.taxfiller.identity.event

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.service.BreakGlassNotifier
import java.time.Instant
import java.time.ZoneId
import java.util.UUID

/**
 * Mail to the user whose data was opened: the day (Sofia time) and a link to "who accessed my data", through
 * the identity outbox in the transaction that opens the session (OP21).
 */
class NotifyBreakGlassNotifier(
    channel: EmailCommandChannel,
    private val props: IdentityProperties,
) : BreakGlassNotifier {
    private val sender = EmailCommandSender(channel, props)

    override fun opened(
        userId: UUID,
        email: String,
        at: Instant,
    ) {
        val day = at.atZone(ZoneId.of(SOFIA)).toLocalDate().toString()
        val link = "${props.publicBaseUrl}${props.breakGlass.activityPath}"
        sender.request(TEMPLATE, userId, email, mapOf("date" to day, "link" to link), REASON)
    }

    companion object {
        const val TEMPLATE = "break_glass_opened"
        const val REASON = "breakglass.opened"
        const val SOFIA = "Europe/Sofia"
    }
}
