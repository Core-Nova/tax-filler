package bg.taxfiller.identity.event

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.model.AcceptedLegalVersions
import bg.taxfiller.identity.service.ClientClaimNotifier
import bg.taxfiller.identity.service.DelegationInvitationNotifier
import bg.taxfiller.identity.service.FirmInvitationNotifier
import bg.taxfiller.identity.service.PasswordResetNotifier
import bg.taxfiller.identity.service.PortalInvitationNotifier
import bg.taxfiller.identity.service.VerificationNotifier
import java.time.LocalDate
import java.util.UUID

/**
 * Requests `notify.email.requested` with the template `verify_email` (sign-up, a repeated sign-up of an unverified
 * address, the admin resend). [channel] is the identity outbox (OP18): the command is stored with the account in one
 * transaction, so sign-up answers 202 while NATS is away, a rolled-back registration sends nothing, and the relay
 * sends the e-mail when the broker is back. V15: with the versions the account accepted, the params also carry
 * `terms_version`, `terms_link`, `privacy_version` and `privacy_link` (the public text, `<web app>/legal/<document>`);
 * without them only `link`.
 */
class NotifyVerificationNotifier(
    channel: EmailCommandChannel,
    private val props: IdentityProperties,
) : VerificationNotifier {
    private val sender = EmailCommandSender(channel, props)

    override fun requestVerification(
        userId: UUID,
        email: String,
        link: String,
        reason: String,
        accepted: AcceptedLegalVersions?,
    ) = sender.request(TEMPLATE, userId, email, mapOf("link" to link) + versionParams(accepted), reason)

    private fun versionParams(accepted: AcceptedLegalVersions?): Map<String, String> =
        if (accepted == null) {
            emptyMap()
        } else {
            mapOf(
                "terms_version" to accepted.termsVersion,
                "terms_link" to "${props.publicBaseUrl}$LEGAL_PATH/${accepted.termsDocument}",
                "privacy_version" to accepted.privacyVersion,
                "privacy_link" to "${props.publicBaseUrl}$LEGAL_PATH/${accepted.privacyDocument}",
            )
        }

    private companion object {
        const val TEMPLATE = "verify_email"
        const val LEGAL_PATH = "/legal"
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
    ) = sender.request(TEMPLATE, userId, email, mapOf("link" to link), REASON)

    companion object {
        const val TEMPLATE = "password_reset"
        const val REASON = "password_reset.requested"
    }
}

/** `delegation_invitation` (link, last day) through the identity outbox, in the transaction that stores the invitation (OP21). */
class NotifyDelegationInvitationNotifier(
    channel: EmailCommandChannel,
    props: IdentityProperties,
) : DelegationInvitationNotifier {
    private val sender = EmailCommandSender(channel, props)

    override fun requestInvitation(
        clientUserId: UUID,
        email: String,
        link: String,
        lastDay: LocalDate,
    ) = sender.request(TEMPLATE, clientUserId, email, mapOf("link" to link, "date" to lastDay.toString()), REASON)

    companion object {
        const val TEMPLATE = "delegation_invitation"
        const val REASON = "delegation.invited"
    }
}

/** `firm_invitation` (link, last day) through the identity outbox, in the transaction that stores the invitation (OP21). */
class NotifyFirmInvitationNotifier(
    channel: EmailCommandChannel,
    props: IdentityProperties,
) : FirmInvitationNotifier {
    private val sender = EmailCommandSender(channel, props)

    override fun requestInvitation(
        inviterUserId: UUID,
        email: String,
        link: String,
        lastDay: LocalDate,
    ) = sender.request(TEMPLATE, inviterUserId, email, mapOf("link" to link, "date" to lastDay.toString()), REASON)

    companion object {
        const val TEMPLATE = "firm_invitation"
        const val REASON = "firm.invited"
    }
}

/** `portal_invitation` (link, last day) through the identity outbox, in the transaction that stores the invitation (OP21). */
class NotifyPortalInvitationNotifier(
    channel: EmailCommandChannel,
    props: IdentityProperties,
) : PortalInvitationNotifier {
    private val sender = EmailCommandSender(channel, props)

    override fun requestInvitation(
        inviterUserId: UUID,
        email: String,
        link: String,
        lastDay: LocalDate,
    ) = sender.request(TEMPLATE, inviterUserId, email, mapOf("link" to link, "date" to lastDay.toString()), REASON)

    companion object {
        const val TEMPLATE = "portal_invitation"
        const val REASON = "portal.invited"
    }
}

/** `client_claim_invitation` (link, last day) through the identity outbox, in the transaction that stores the invitation (OP21). */
class NotifyClientClaimNotifier(
    channel: EmailCommandChannel,
    props: IdentityProperties,
) : ClientClaimNotifier {
    private val sender = EmailCommandSender(channel, props)

    override fun requestClaim(
        inviterUserId: UUID,
        email: String,
        link: String,
        lastDay: LocalDate,
    ) = sender.request(TEMPLATE, inviterUserId, email, mapOf("link" to link, "date" to lastDay.toString()), REASON)

    companion object {
        const val TEMPLATE = "client_claim_invitation"
        const val REASON = "client.claim_invited"
    }
}
