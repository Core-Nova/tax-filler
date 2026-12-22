package bg.taxfiller.identity.service

import bg.taxfiller.identity.model.AcceptedLegalVersions
import java.time.LocalDate
import java.util.UUID

/**
 * Asks for a verification email. identity-service does not send email itself: notification-service
 * owns templates and the SMTP provider (see `contracts/events/notify.md`). [accepted] (V15): the terms and
 * privacy-notice versions the account accepted, named in the e-mail with a link to each; null leaves that line out.
 */
interface VerificationNotifier {
    fun requestVerification(
        userId: UUID,
        email: String,
        link: String,
        reason: String,
        accepted: AcceptedLegalVersions? = null,
    )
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
        lastDay: LocalDate,
    )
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
        lastDay: LocalDate,
    )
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
        lastDay: LocalDate,
    )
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
        lastDay: LocalDate,
    )
}

/**
 * Asks for the e-mail to a verified account whose address was used to sign up on a firm's public page (AF56, template
 * `firm_join_existing`, param `link` to `/firms/by-id/<firmId>/join`): sign in and join instead. No account change is
 * made. The link names the firm by the id identity checked, never by a page address the caller sent (identity keeps no
 * page addresses, so it could not tell one firm's from another's); the web app finds the page from the id.
 */
fun interface FirmJoinNotifier {
    fun requestJoin(
        userId: UUID,
        email: String,
        firmId: UUID,
    )
}
