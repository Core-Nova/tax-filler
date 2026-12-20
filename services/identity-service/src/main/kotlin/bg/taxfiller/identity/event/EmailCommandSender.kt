package bg.taxfiller.identity.event

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.EmailRecipient
import bg.taxfiller.messaging.EmailRequested
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.OutboxWriter
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.transaction.support.TransactionSynchronization
import org.springframework.transaction.support.TransactionSynchronizationManager
import java.time.Clock
import java.util.UUID

/** Where a built `notify.email.requested` command goes: published after the commit, or stored in the outbox (OP18). */
fun interface EmailCommandChannel {
    fun send(
        userId: UUID,
        command: EmailRequested,
    )
}

/**
 * Publishes after the surrounding transaction commits (at once when there is none), so a rolled-back change sends
 * nothing. The publish runs on the request thread: while NATS is away it waits for the connect timeout and the e-mail
 * is lost (logged with the user id and the kind of failure only, never the address or the link).
 */
class AfterCommitEmailChannel(
    private val publisher: CommandPublisher,
    private val json: ObjectMapper,
    private val failureLabel: String,
) : EmailCommandChannel {
    private val log = LoggerFactory.getLogger(AfterCommitEmailChannel::class.java)

    override fun send(
        userId: UUID,
        command: EmailRequested,
    ) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            publish(userId, command)
            return
        }
        TransactionSynchronizationManager.registerSynchronization(AfterCommitPublish(this, userId, command))
    }

    @Suppress("TooGenericExceptionCaught") // any publish failure only loses this e-mail; the change itself stands
    internal fun publish(
        userId: UUID,
        command: EmailRequested,
    ) {
        try {
            publisher.publish(NotifyContract.EMAIL_REQUESTED, command.messageId, json.writeValueAsBytes(command))
        } catch (e: Exception) {
            log.warn("{} not published user={} error={}", failureLabel, userId, e.javaClass.simpleName)
        }
    }
}

private class AfterCommitPublish(
    private val channel: AfterCommitEmailChannel,
    private val userId: UUID,
    private val command: EmailRequested,
) : TransactionSynchronization {
    override fun afterCommit() = channel.publish(userId, command)
}

/**
 * Writes the command as a row of the identity outbox in the caller's transaction (OP18): the request never touches NATS,
 * a rolled-back change sends nothing, and the relay publishes the row when the broker is reachable (retry with backoff,
 * creation order). The row id is the command's `messageId`, so the JetStream de-duplication and notification-service's
 * message log see one id however often the relay publishes the row. The payload holds the address and the link (needed to
 * deliver); it is never logged, and published rows are purged after the outbox retention.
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
 * Builds `notify.email.requested` (a fresh message id, the default locale) and hands it to a [EmailCommandChannel]. Shared
 * by the e-mail notifiers; which channel each one uses is decided in `NotifyConfig`.
 */
class EmailCommandSender(
    private val channel: EmailCommandChannel,
    private val props: IdentityProperties,
) {
    /** The after-commit publish, for the notifiers not moved to the outbox. */
    constructor(
        publisher: CommandPublisher,
        json: ObjectMapper,
        props: IdentityProperties,
        failureLabel: String,
    ) : this(AfterCommitEmailChannel(publisher, json, failureLabel), props)

    fun requestAfterCommit(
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
