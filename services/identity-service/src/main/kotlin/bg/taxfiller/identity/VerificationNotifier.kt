package bg.taxfiller.identity

import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.JetStreamCommandPublisher
import bg.taxfiller.messaging.NotifyContract
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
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
    publisher: CommandPublisher,
    json: ObjectMapper,
    props: IdentityProperties,
) : VerificationNotifier {
    private val sender = EmailCommandSender(publisher, json, props, "verification email")

    override fun requestVerification(
        userId: UUID,
        email: String,
        link: String,
        reason: String,
    ) = sender.requestAfterCommit(TEMPLATE, userId, email, mapOf("link" to link), reason)

    private companion object {
        const val TEMPLATE = "verify_email"
    }
}

/**
 * Asks for the password-reset email (template `password_reset`, param `link`) through the same after-commit
 * command publisher as the verification email.
 */
interface PasswordResetNotifier {
    fun requestReset(
        userId: UUID,
        email: String,
        link: String,
    )
}

class NotifyPasswordResetNotifier(
    publisher: CommandPublisher,
    json: ObjectMapper,
    props: IdentityProperties,
) : PasswordResetNotifier {
    private val sender = EmailCommandSender(publisher, json, props, "password reset email")

    override fun requestReset(
        userId: UUID,
        email: String,
        link: String,
    ) = sender.requestAfterCommit(TEMPLATE, userId, email, mapOf("link" to link), REASON)

    companion object {
        const val TEMPLATE = "password_reset"
        const val REASON = "password_reset.requested"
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

    @Bean
    fun passwordResetNotifier(
        @Qualifier("notifyPublisher") publisher: JetStreamCommandPublisher,
        json: ObjectMapper,
        props: IdentityProperties,
    ): PasswordResetNotifier = NotifyPasswordResetNotifier(publisher, json, props)
}
