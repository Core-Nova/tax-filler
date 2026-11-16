package bg.taxfiller.identity

import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.EmailRecipient
import bg.taxfiller.messaging.EmailRequested
import bg.taxfiller.messaging.JetStreamCommandPublisher
import bg.taxfiller.messaging.NotifyContract
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.transaction.support.TransactionSynchronization
import org.springframework.transaction.support.TransactionSynchronizationManager
import java.time.Clock
import java.util.UUID

/**
 * Asks for a verification email. identity-service does not send email itself: notification-service
 * owns templates and the SMTP provider (see `contracts/events/notify.md`).
 */
interface VerificationNotifier {
    fun requestVerification(
        userId: UUID,
        email: String,
        link: String,
        reason: String,
    )
}

/**
 * Publishes `notify.email.requested` with the template `verify_email`. The publish happens after the
 * surrounding transaction commits, so a rolled-back registration sends nothing. There is no outbox:
 * if NATS is away at that moment the email is lost and the user asks for a new link (limited to 1 a
 * minute and 5 a day), which is acceptable for this message.
 */
class NotifyVerificationNotifier(
    private val publisher: CommandPublisher,
    private val json: ObjectMapper,
    private val props: IdentityProperties,
) : VerificationNotifier {
    private val log = LoggerFactory.getLogger(NotifyVerificationNotifier::class.java)

    override fun requestVerification(
        userId: UUID,
        email: String,
        link: String,
        reason: String,
    ) {
        val command =
            EmailRequested(
                messageId = UUID.randomUUID().toString(),
                template = TEMPLATE,
                locale = props.defaultLocale,
                recipient = EmailRecipient(userId, email),
                params = mapOf("link" to link),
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
            // no address, no link, no exception text: only who is affected and what kind of failure
            log.warn("verification email not published user={} error={}", userId, e.javaClass.simpleName)
        }
    }

    private companion object {
        const val TEMPLATE = "verify_email"
    }
}

/** Wiring for the email command: a lazily connecting publisher, so the service starts without NATS. */
@Configuration
class NotifyConfig {
    @Bean
    fun clock(): Clock = Clock.systemUTC()

    @Bean(destroyMethod = "close")
    fun notifyPublisher(props: IdentityProperties): JetStreamCommandPublisher =
        JetStreamCommandPublisher(props.natsUrl, "identity-service", NotifyContract.streamSpec)

    @Bean
    fun verificationNotifier(
        @Qualifier("notifyPublisher") publisher: JetStreamCommandPublisher,
        json: ObjectMapper,
        props: IdentityProperties,
    ): VerificationNotifier = NotifyVerificationNotifier(publisher, json, props)
}
