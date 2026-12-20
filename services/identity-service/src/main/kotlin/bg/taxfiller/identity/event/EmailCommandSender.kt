package bg.taxfiller.identity.event

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.messaging.EmailRecipient
import bg.taxfiller.messaging.EmailRequested
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.OutboxWriter
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.util.UUID

/** Where a built `notify.email.requested` command goes: the identity outbox in production (OP18, OP21), a list in tests. */
fun interface EmailCommandChannel {
    fun send(
        userId: UUID,
        command: EmailRequested,
    )
}

/**
 * Writes the command as a row of the identity outbox in the caller's transaction (OP18, OP21): the request never touches
 * NATS, a rolled-back change sends nothing, and the relay publishes the row when the broker is reachable (retry with
 * backoff, creation order). The row id is the command's `messageId`, so the JetStream de-duplication and
 * notification-service's message log see one id however often the relay publishes the row. The payload holds the address
 * and the link (needed to deliver); it is never logged, and `NotifyOutboxCleanupService` blanks it once the row is published.
 */
class OutboxEmailChannel(
    private val outbox: OutboxWriter,
    private val json: ObjectMapper,
    private val clock: Clock,
) : EmailCommandChannel {
    override fun send(
        userId: UUID,
        command: EmailRequested,
    ) {
        outbox.add(UUID.fromString(command.messageId), NotifyContract.EMAIL_REQUESTED, json.writeValueAsString(command), clock.instant())
    }
}

/**
 * Builds `notify.email.requested` (a fresh message id, the default locale) and hands it to an [EmailCommandChannel]. Shared
 * by the e-mail notifiers; `NotifyConfig` gives each of them the outbox channel.
 */
class EmailCommandSender(
    private val channel: EmailCommandChannel,
    private val props: IdentityProperties,
) {
    /** Hands the command to the channel; with the outbox it is sent only if the caller's transaction commits. */
    fun request(
        template: String,
        userId: UUID,
        email: String,
        params: Map<String, String>,
        reason: String,
    ) {
        val command =
            EmailRequested(
                messageId = UUID.randomUUID().toString(),
                template = template,
                locale = props.defaultLocale,
                recipient = EmailRecipient(userId, email),
                params = params,
                reason = reason,
            )
        channel.send(userId, command)
    }
}
