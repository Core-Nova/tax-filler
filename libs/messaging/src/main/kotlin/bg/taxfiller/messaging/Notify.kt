package bg.taxfiller.messaging

import java.time.Duration
import java.util.UUID

/** The `notify.email.requested` command: the only way a service asks for an email to be sent. */
object NotifyContract {
    const val STREAM = "NOTIFY"
    const val EMAIL_REQUESTED = "notify.email.requested"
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
