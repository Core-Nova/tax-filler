package bg.taxfiller.identity.event

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.EmailRecipient
import bg.taxfiller.messaging.EmailRequested
import bg.taxfiller.messaging.NotifyContract
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.transaction.support.TransactionSynchronization
import org.springframework.transaction.support.TransactionSynchronizationManager
import java.util.UUID

/**
 * Publishes `notify.email.requested` after the surrounding transaction commits (at once when there is none), so a
 * rolled-back change sends nothing. Shared by the verification and the password-reset notifiers; a failed publish is
 * logged with the user id and the kind of failure only, never the address or the link.
 */
class EmailCommandSender(
    private val publisher: CommandPublisher,
    private val json: ObjectMapper,
    private val props: IdentityProperties,
    private val failureLabel: String,
) {
    private val log = LoggerFactory.getLogger(EmailCommandSender::class.java)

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
        afterCommit { publish(userId, command) }
    }

    private fun afterCommit(action: () -> Unit) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            action()
            return
        }
        TransactionSynchronizationManager.registerSynchronization(
            object : TransactionSynchronization {
                override fun afterCommit() = action()
            },
        )
    }

    private fun publish(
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
