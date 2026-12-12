package bg.taxfiller.identity.service

import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.identity.PortalInvitationNotifier
import bg.taxfiller.identity.UserRepository
import bg.taxfiller.identity.event.FirmEventRecorder
import bg.taxfiller.identity.model.ContactInvitation
import bg.taxfiller.identity.model.EmailHashes
import bg.taxfiller.identity.model.FirmCaller
import bg.taxfiller.identity.model.InvitationStatus
import bg.taxfiller.identity.model.OneTimeTokens
import bg.taxfiller.identity.repository.ContactInvitationRepository
import bg.taxfiller.identity.repository.MembershipRepository
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.time.ZoneId
import java.util.UUID

/**
 * Invitations to a firm's client portal. practice-service, which owns the portal accesses, asks for one with the
 * member's own token; the invited person accepts with the single-use code from the mail. Only SHA-256 hashes of the code
 * and of the address are stored, and neither is ever logged. Accepting only announces it
 * (`identity.firm.contact_joined.v1`): the contact token follows once practice-service has activated the access.
 */
@Service
class ContactInvitationService(
    private val invitations: ContactInvitationRepository,
    private val memberships: MembershipRepository,
    private val users: UserRepository,
    private val notices: ContactInvitationNotices,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(ContactInvitationService::class.java)

    /** Stores the invitation, ends earlier open ones to the same access and asks for the mail after commit. */
    @Transactional
    fun invite(
        caller: FirmCaller,
        portalAccessId: UUID,
        email: String,
    ): ContactInvitation {
        val now = clock.instant()
        invitations.cancelOpen(caller.firmId, portalAccessId, now)
        val code = OneTimeTokens.generate()
        val invitation =
            ContactInvitation(
                id = UUID.randomUUID(),
                firmId = caller.firmId,
                portalAccessId = portalAccessId,
                emailHash = EmailHashes.of(email),
                status = InvitationStatus.OPEN,
                expiresAt = now.plus(notices.validFor),
                createdBy = caller.userId,
                createdAt = now,
            )
        invitations.insert(invitation, OneTimeTokens.hash(code))
        notices.invited(invitation, email, code)
        log.info("portal invitation created firm={} invitation={} by={}", caller.firmId, invitation.id, caller.userId)
        return invitation
    }

    /**
     * Accepts in person. A code that is unknown, used, replaced, past its time, or sent to another address than the
     * account's verified one is 404 `invitation_not_found`, all alike; someone who is or was a member of the firm is
     * 409 `already_member`, because a person never holds firm roles and the contact role in the same firm.
     */
    @Transactional
    fun accept(
        userId: UUID,
        code: String,
    ): ContactInvitation {
        val user = users.findById(userId) ?: throw NotFoundException("user_not_found")
        val now = clock.instant()
        val invitation = invitations.findByCodeHashForUpdate(OneTimeTokens.hash(code))
        val addressMatches = user.emailVerified && invitation?.emailHash == EmailHashes.of(user.email)
        if (invitation == null || !invitation.isOpen(now) || !addressMatches) {
            throw NotFoundException(FirmInvitationService.INVITATION_NOT_FOUND)
        }
        if (memberships.findByFirmAndUser(invitation.firmId, userId) != null) {
            throw ConflictException("already_member", "A member of the firm cannot be its portal contact")
        }
        invitations.markAccepted(invitation.id, userId, now)
        notices.accepted(invitation, userId)
        log.info("portal invitation accepted firm={} invitation={}", invitation.firmId, invitation.id)
        return invitation
    }
}

/** What a portal invitation sets off besides its row: the mail with the code, and the event of the acceptance. */
@Service
class ContactInvitationNotices(
    private val notifier: PortalInvitationNotifier,
    private val events: FirmEventRecorder,
    private val props: IdentityProperties,
) {
    private val zone: ZoneId = ZoneId.of(props.delegation.zone)

    val validFor: Duration get() = Duration.ofDays(props.firms.invitationDays)

    fun invited(
        invitation: ContactInvitation,
        email: String,
        code: String,
    ) {
        val link = "${props.publicBaseUrl}${props.firms.portalAcceptPath}?code=$code"
        notifier.requestInvitation(invitation.createdBy, email, link, invitation.expiresAt.atZone(zone).toLocalDate())
    }

    fun accepted(
        invitation: ContactInvitation,
        userId: UUID,
    ) = events.contactJoined(invitation, userId)
}
