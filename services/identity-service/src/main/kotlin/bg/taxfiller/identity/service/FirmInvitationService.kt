package bg.taxfiller.identity.service

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.event.FirmEventRecorder
import bg.taxfiller.identity.model.EmailHashes
import bg.taxfiller.identity.model.FirmCaller
import bg.taxfiller.identity.model.FirmInvitation
import bg.taxfiller.identity.model.FirmMover
import bg.taxfiller.identity.model.FirmRoleRules
import bg.taxfiller.identity.model.InviteKind
import bg.taxfiller.identity.model.MemberKind
import bg.taxfiller.identity.model.Membership
import bg.taxfiller.identity.model.NewFirmInvitation
import bg.taxfiller.identity.model.OneTimeTokens
import bg.taxfiller.identity.repository.ActiveFirmRepository
import bg.taxfiller.identity.repository.FirmInvitationRepository
import bg.taxfiller.identity.repository.MembershipRepository
import bg.taxfiller.identity.repository.UserRepository
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.util.UUID

/**
 * Invitations to join a firm (AX04). The partner invites an address with the roles it will hold; the person accepts
 * with the single-use code from the mail (7 days, [FirmJoinService]). As for delegation invitations, only SHA-256
 * hashes of the code and of the address are stored, and neither is ever logged.
 */
@Service
class FirmInvitationService(
    private val invitations: FirmInvitationRepository,
    private val notifier: FirmInvitationNotifier,
    private val props: IdentityProperties,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(FirmInvitationService::class.java)
    private val zone: ZoneId = ZoneId.of(props.delegation.zone)

    /** Stores the invitation and asks for the mail after commit; the code only goes into the mail. */
    @Transactional
    fun invite(
        caller: FirmCaller,
        email: String,
        roles: Set<String>,
    ): FirmInvitation {
        if (!FirmRoleRules.valid(roles)) throw ProblemException(HttpStatus.BAD_REQUEST, "role_unknown", "Unknown firm role")
        val now = clock.instant()
        val code = OneTimeTokens.generate()
        val expiresAt = now.plus(Duration.ofDays(props.firms.invitationDays))
        val invitation =
            NewFirmInvitation(
                UUID.randomUUID(),
                caller.firmId,
                EmailHashes.of(email),
                OneTimeTokens.hash(code),
                roles,
                expiresAt,
                caller.userId,
                now,
            )
        invitations.insert(invitation)
        val link = "${props.publicBaseUrl}${props.firms.acceptPath}?code=$code"
        notifier.requestInvitation(caller.userId, email.trim(), link, expiresAt.atZone(zone).toLocalDate())
        log.info("firm invitation created firm={} invitation={} by={}", caller.firmId, invitation.id, caller.userId)
        return invitations.findById(invitation.id)!!
    }

    @Transactional(readOnly = true)
    fun list(caller: FirmCaller): List<FirmInvitation> = invitations.listByFirm(caller.firmId, MemberService.PAGE_LIMIT)

    /**
     * Cancels an open invitation of the caller's firm ([InviteKind.machine]); one already accepted, cancelled or expired
     * is left as it is (the answer is the same). Another firm's (or an unknown id) is 404 `invitation_not_found`.
     */
    @Transactional
    fun cancel(
        caller: FirmCaller,
        id: String,
    ) {
        val invitation = runCatching { UUID.fromString(id) }.getOrNull()?.let { invitations.findById(it) }
        if (invitation == null || invitation.firmId != caller.firmId) throw NotFoundException(INVITATION_NOT_FOUND)
        val status = InviteKind.statusOf(invitation, clock.instant())
        if (InviteKind.machine.targetOf(status, InviteKind.CANCEL) == null) return
        InviteKind.machine.move(status, InviteKind.CANCELLED, FirmMover(caller))
        if (invitations.cancel(invitation.id)) log.info("firm invitation cancelled firm={} invitation={}", caller.firmId, invitation.id)
    }

    companion object {
        const val INVITATION_NOT_FOUND = "invitation_not_found"
    }
}

/**
 * Accepting an invitation to a firm (AX04): creates the membership with the invitation's roles (or reactivates a
 * former one) and publishes `identity.member.joined.v1`.
 */
@Service
class FirmJoinService(
    private val invitations: FirmInvitationRepository,
    private val memberships: MembershipRepository,
    private val activeFirms: ActiveFirmRepository,
    private val users: UserRepository,
    private val events: FirmEventRecorder,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(FirmJoinService::class.java)

    /**
     * Joins the firm. A code that is unknown, used, cancelled, past its time, or sent to another address is 404
     * `invitation_not_found`, all alike; an active member already is 409 `already_member`. The firm becomes the person's
     * active firm when they have none.
     */
    @Transactional
    fun accept(
        userId: UUID,
        code: String,
    ): Membership {
        val user = users.findById(userId) ?: throw NotFoundException("user_not_found")
        val now = clock.instant()
        val invitation = invitations.findByCodeHashForUpdate(OneTimeTokens.hash(code))
        if (invitation == null || !invitation.isOpen(now) || invitation.emailHash != EmailHashes.of(user.email)) {
            throw NotFoundException(FirmInvitationService.INVITATION_NOT_FOUND)
        }
        InviteKind.automatic.move(InviteKind.statusOf(invitation, now), InviteKind.ACCEPTED, FirmMover.SYSTEM)
        val member = join(invitation, userId, now)
        invitations.markAccepted(invitation.id, userId, now)
        if (activeFirms.of(userId) == null) activeFirms.set(userId, invitation.firmId)
        events.memberJoined(member, userId)
        log.info("firm invitation accepted firm={} invitation={} member={}", invitation.firmId, invitation.id, member.id)
        return member
    }

    private fun join(
        invitation: FirmInvitation,
        userId: UUID,
        now: Instant,
    ): Membership {
        val existing = memberships.findByFirmAndUser(invitation.firmId, userId)
        if (existing == null) {
            val member =
                Membership.joining(invitation.firmId, userId, invitation.roles, now)
            memberships.insert(member)
            return member
        }
        if (existing.isActive) throw ConflictException("already_member", "Already a member of this firm")
        MemberKind.automatic.move(MemberKind.statusOf(existing), MemberKind.ACTIVE, FirmMover.SYSTEM)
        return memberships.reactivate(existing.id, invitation.roles)!!
    }
}
