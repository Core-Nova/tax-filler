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

/**
 * Asks for the invitation e-mail to an accountant (template `delegation_invitation`, params `link` and `date`, the last
 * day the code works). The invited person may have no account yet, so the message is filed under the inviting client's
 * id ([clientUserId]); the address is used to deliver only, as for every e-mail.
 */
interface DelegationInvitationNotifier {
    fun requestInvitation(
        clientUserId: UUID,
        email: String,
        link: String,
        lastDay: java.time.LocalDate,
    )
}

class NotifyDelegationInvitationNotifier(
    publisher: CommandPublisher,
    json: ObjectMapper,
    props: IdentityProperties,
) : DelegationInvitationNotifier {
    private val sender = EmailCommandSender(publisher, json, props, "delegation invitation email")

    override fun requestInvitation(
        clientUserId: UUID,
        email: String,
        link: String,
        lastDay: java.time.LocalDate,
    ) = sender.requestAfterCommit(TEMPLATE, clientUserId, email, mapOf("link" to link, "date" to lastDay.toString()), REASON)

    companion object {
        const val TEMPLATE = "delegation_invitation"
        const val REASON = "delegation.invited"
    }
}

/**
 * Asks for the invitation e-mail to join a firm (template `firm_invitation`, params `link` and `date`, the last day the
 * code works, AX04). The invited person may have no account yet, so the message is filed under the inviting member's
 * account id ([inviterUserId]); the address is used to deliver only.
 */
interface FirmInvitationNotifier {
    fun requestInvitation(
        inviterUserId: UUID,
        email: String,
        link: String,
        lastDay: java.time.LocalDate,
    )
}

class NotifyFirmInvitationNotifier(
    publisher: CommandPublisher,
    json: ObjectMapper,
    props: IdentityProperties,
) : FirmInvitationNotifier {
    private val sender = EmailCommandSender(publisher, json, props, "firm invitation email")

    override fun requestInvitation(
        inviterUserId: UUID,
        email: String,
        link: String,
        lastDay: java.time.LocalDate,
    ) = sender.requestAfterCommit(TEMPLATE, inviterUserId, email, mapOf("link" to link, "date" to lastDay.toString()), REASON)

    companion object {
        const val TEMPLATE = "firm_invitation"
        const val REASON = "firm.invited"
    }
}

/**
 * Asks for the invitation e-mail to a firm's client portal (template `portal_invitation`, params `link` and `date`, the
 * last day the code works). Filed under the inviting member's account id, as the firm invitation is.
 */
interface PortalInvitationNotifier {
    fun requestInvitation(
        inviterUserId: UUID,
        email: String,
        link: String,
        lastDay: java.time.LocalDate,
    )
}

class NotifyPortalInvitationNotifier(
    publisher: CommandPublisher,
    json: ObjectMapper,
    props: IdentityProperties,
) : PortalInvitationNotifier {
    private val sender = EmailCommandSender(publisher, json, props, "portal invitation email")

    override fun requestInvitation(
        inviterUserId: UUID,
        email: String,
        link: String,
        lastDay: java.time.LocalDate,
    ) = sender.requestAfterCommit(TEMPLATE, inviterUserId, email, mapOf("link" to link, "date" to lastDay.toString()), REASON)

    companion object {
        const val TEMPLATE = "portal_invitation"
        const val REASON = "portal.invited"
    }
}

/**
 * Asks for the claim link to a managed client (AC06, template `client_claim_invitation`, params `link` and `date`, the
 * last day the code works). Filed under the inviting workspace member's account id: the client has no account yet.
 */
interface ClientClaimNotifier {
    fun requestClaim(
        inviterUserId: UUID,
        email: String,
        link: String,
        lastDay: java.time.LocalDate,
    )
}

class NotifyClientClaimNotifier(
    publisher: CommandPublisher,
    json: ObjectMapper,
    props: IdentityProperties,
) : ClientClaimNotifier {
    private val sender = EmailCommandSender(publisher, json, props, "client claim email")

    override fun requestClaim(
        inviterUserId: UUID,
        email: String,
        link: String,
        lastDay: java.time.LocalDate,
    ) = sender.requestAfterCommit(TEMPLATE, inviterUserId, email, mapOf("link" to link, "date" to lastDay.toString()), REASON)

    companion object {
        const val TEMPLATE = "client_claim_invitation"
        const val REASON = "client.claim_invited"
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

    @Bean
    fun delegationInvitationNotifier(
        @Qualifier("notifyPublisher") publisher: JetStreamCommandPublisher,
        json: ObjectMapper,
        props: IdentityProperties,
    ): DelegationInvitationNotifier = NotifyDelegationInvitationNotifier(publisher, json, props)

    @Bean
    fun firmInvitationNotifier(
        @Qualifier("notifyPublisher") publisher: JetStreamCommandPublisher,
        json: ObjectMapper,
        props: IdentityProperties,
    ): FirmInvitationNotifier = NotifyFirmInvitationNotifier(publisher, json, props)

    @Bean
    fun portalInvitationNotifier(
        @Qualifier("notifyPublisher") publisher: JetStreamCommandPublisher,
        json: ObjectMapper,
        props: IdentityProperties,
    ): PortalInvitationNotifier = NotifyPortalInvitationNotifier(publisher, json, props)

    @Bean
    fun clientClaimNotifier(
        @Qualifier("notifyPublisher") publisher: JetStreamCommandPublisher,
        json: ObjectMapper,
        props: IdentityProperties,
    ): ClientClaimNotifier = NotifyClientClaimNotifier(publisher, json, props)
}
