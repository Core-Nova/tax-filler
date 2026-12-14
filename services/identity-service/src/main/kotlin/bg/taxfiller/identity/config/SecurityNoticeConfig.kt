package bg.taxfiller.identity.config

import bg.taxfiller.identity.EmailCommandSender
import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.identity.service.SecurityNotifier
import bg.taxfiller.messaging.CommandPublisher
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Instant
import java.time.ZoneId
import java.util.UUID

/** Publishes the security notices as `notify.email.requested` (templates `password_changed`, `new_sign_in`, `two_factor_changed`,
 * `sign_in_method_changed`). */
class NotifySecurityNotifier(
    publisher: CommandPublisher,
    json: ObjectMapper,
    private val props: IdentityProperties,
) : SecurityNotifier {
    private val sender = EmailCommandSender(publisher, json, props, "security notice")

    override fun passwordChanged(
        userId: UUID,
        email: String,
        at: Instant,
    ) = send(PASSWORD_CHANGED, "password.changed", userId, email, at)

    override fun newSignIn(
        userId: UUID,
        email: String,
        at: Instant,
    ) = send(NEW_SIGN_IN, "sign_in.new_device", userId, email, at)

    override fun twoFactorChanged(
        userId: UUID,
        email: String,
        at: Instant,
    ) = send(TWO_FACTOR_CHANGED, "two_factor.changed", userId, email, at)

    override fun signInMethodChanged(
        userId: UUID,
        email: String,
        at: Instant,
        linked: Boolean,
    ) = send(SIGN_IN_METHOD_CHANGED, if (linked) "sign_in_method.linked" else "sign_in_method.unlinked", userId, email, at)

    private fun send(
        template: String,
        reason: String,
        userId: UUID,
        email: String,
        at: Instant,
    ) {
        val day = at.atZone(ZoneId.of(SOFIA)).toLocalDate().toString()
        sender.requestAfterCommit(template, userId, email, mapOf("date" to day, "link" to "${props.publicBaseUrl}$SECURITY_PATH"), reason)
    }

    companion object {
        const val PASSWORD_CHANGED = "password_changed"
        const val NEW_SIGN_IN = "new_sign_in"
        const val TWO_FACTOR_CHANGED = "two_factor_changed"
        const val SIGN_IN_METHOD_CHANGED = "sign_in_method_changed"
        const val SECURITY_PATH = "/account/security"
        const val SOFIA = "Europe/Sofia"
    }
}

@Configuration
class SecurityNoticeConfig {
    @Bean
    fun securityNotifier(
        @Qualifier("notifyPublisher") publisher: CommandPublisher,
        json: ObjectMapper,
        props: IdentityProperties,
    ): SecurityNotifier = NotifySecurityNotifier(publisher, json, props)
}
