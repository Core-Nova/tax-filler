package bg.taxfiller.identity.event

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.service.InactivityNotifier
import java.time.LocalDate
import java.util.UUID

/**
 * Requests `notify.email.requested` with template `account_inactivity_warning` (V17) through the identity outbox, in the
 * transaction that records the warning: `date` the first day the account may be deleted, `link` the web app's account
 * page, where signing in keeps the account and the data can be downloaded or the account deleted at once. No name,
 * activity date or content.
 */
class NotifyInactivityNotifier(
    channel: EmailCommandChannel,
    private val props: IdentityProperties,
) : InactivityNotifier {
    private val sender = EmailCommandSender(channel, props)

    override fun warn(
        userId: UUID,
        email: String,
        deleteOn: LocalDate,
    ) {
        sender.request(
            TEMPLATE,
            userId,
            email,
            mapOf("date" to deleteOn.toString(), "link" to "${props.publicBaseUrl}$ACCOUNT_PATH"),
            REASON,
        )
    }

    companion object {
        const val TEMPLATE = "account_inactivity_warning"
        const val REASON = "account.inactivity_warning"
        const val ACCOUNT_PATH = "/account"
    }
}
