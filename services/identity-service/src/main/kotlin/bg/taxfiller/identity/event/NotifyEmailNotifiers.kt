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
 * Requests `notify.email.requested` with the template `verify_email` (sign-up, a repeated sign-up of an unverified
 * address, the admin resend). [channel] is the identity outbox (OP18): the command is stored with the account in one
 * transaction, so sign-up answers 202 while NATS is away, a rolled-back registration sends nothing, and the relay
 * sends the e-mail when the broker is back.
 */
class NotifyVerificationNotifier(
    channel: EmailCommandChannel,
    props: IdentityProperties,
) : VerificationNotifier {
    private val sender = EmailCommandSender(channel, props)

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

/** `password_reset` through the identity outbox, like the verification e-mail (OP18). */
class NotifyPasswordResetNotifier(
    channel: EmailCommandChannel,
    props: IdentityProperties,
) : PasswordResetNotifier {
    private val sender = EmailCommandSender(channel, props)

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
