package bg.taxfiller.identity.event

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.service.BreakGlassNotifier
import bg.taxfiller.messaging.CommandPublisher
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Instant
import java.time.ZoneId
import java.util.UUID

/** Mail to the user whose data was opened: the day (Sofia time) and a link to "who accessed my data". */
class NotifyBreakGlassNotifier(
    publisher: CommandPublisher,
    json: ObjectMapper,
    private val props: IdentityProperties,
) : BreakGlassNotifier {
    private val sender = EmailCommandSender(publisher, json, props, "break-glass notice")

    override fun opened(
        userId: UUID,
        email: String,
        at: Instant,
    ) {
        val day = at.atZone(ZoneId.of(SOFIA)).toLocalDate().toString()
        val link = "${props.publicBaseUrl}${props.breakGlass.activityPath}"
        sender.requestAfterCommit(TEMPLATE, userId, email, mapOf("date" to day, "link" to link), REASON)
    }

    companion object {
        const val TEMPLATE = "break_glass_opened"
        const val REASON = "breakglass.opened"
        const val SOFIA = "Europe/Sofia"
    }
}
