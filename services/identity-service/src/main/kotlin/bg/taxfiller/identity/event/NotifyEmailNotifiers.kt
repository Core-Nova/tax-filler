package bg.taxfiller.identity.event

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.service.ClientClaimNotifier
import bg.taxfiller.identity.service.DelegationInvitationNotifier
import bg.taxfiller.identity.service.FirmInvitationNotifier
import bg.taxfiller.identity.service.PasswordResetNotifier
import bg.taxfiller.identity.service.PortalInvitationNotifier
import bg.taxfiller.identity.service.VerificationNotifier
import bg.taxfiller.messaging.CommandPublisher
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.LocalDate
import java.util.UUID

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
        lastDay: LocalDate,
    ) = sender.requestAfterCommit(TEMPLATE, clientUserId, email, mapOf("link" to link, "date" to lastDay.toString()), REASON)

    companion object {
        const val TEMPLATE = "delegation_invitation"
        const val REASON = "delegation.invited"
    }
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
        lastDay: LocalDate,
    ) = sender.requestAfterCommit(TEMPLATE, inviterUserId, email, mapOf("link" to link, "date" to lastDay.toString()), REASON)

    companion object {
        const val TEMPLATE = "firm_invitation"
        const val REASON = "firm.invited"
    }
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
        lastDay: LocalDate,
    ) = sender.requestAfterCommit(TEMPLATE, inviterUserId, email, mapOf("link" to link, "date" to lastDay.toString()), REASON)

    companion object {
        const val TEMPLATE = "portal_invitation"
        const val REASON = "portal.invited"
    }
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
        lastDay: LocalDate,
    ) = sender.requestAfterCommit(TEMPLATE, inviterUserId, email, mapOf("link" to link, "date" to lastDay.toString()), REASON)

    companion object {
        const val TEMPLATE = "client_claim_invitation"
        const val REASON = "client.claim_invited"
    }
}
