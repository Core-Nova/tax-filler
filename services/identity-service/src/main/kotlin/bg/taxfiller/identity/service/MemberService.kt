package bg.taxfiller.identity.service

import bg.taxfiller.identity.event.FirmEventRecorder
import bg.taxfiller.identity.model.FirmCaller
import bg.taxfiller.identity.model.FirmMover
import bg.taxfiller.identity.model.FirmRoleRules
import bg.taxfiller.identity.model.MemberChange
import bg.taxfiller.identity.model.MemberKind
import bg.taxfiller.identity.model.Membership
import bg.taxfiller.identity.repository.ActiveFirmRepository
import bg.taxfiller.identity.repository.MembershipRepository
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

/**
 * The members of the caller's active firm (AX04): list and read them; the partner changes roles and teams, deactivates
 * (with a handover) and reactivates. A firm always keeps one active partner (409 `last_partner`). Deactivation ends
 * every session of that person, so their refresh tokens stop at once; their access tokens are refused by the firm
 * services from `identity.member.deactivated.v1`, and here at once (`member_inactive`).
 */
@Service
class MemberService(
    private val memberships: MembershipRepository,
    private val activeFirms: ActiveFirmRepository,
    private val sessions: UserSessions,
    private val events: FirmEventRecorder,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(MemberService::class.java)

    @Transactional(readOnly = true)
    fun list(caller: FirmCaller): List<Membership> = memberships.listByFirm(caller.firmId, PAGE_LIMIT)

    /** A member of the caller's firm; a member of another firm is 404 `member_not_found` like an unknown id. */
    @Transactional(readOnly = true)
    fun get(
        caller: FirmCaller,
        id: String,
    ): Membership = inFirm(caller, id, memberships::findById)

    /**
     * New roles and team; [expectedVersion] (from `If-Match`) is optional. The last active partner keeps the role. A change
     * of roles writes `identity.member.changed.v1` in the same transaction; a change of team alone announces nothing.
     */
    @Transactional
    fun change(
        caller: FirmCaller,
        id: String,
        change: MemberChange,
        expectedVersion: Int?,
    ): Membership {
        val member = inFirm(caller, id, memberships::findByIdForUpdate)
        if (expectedVersion != null && expectedVersion != member.version) throw RecordChanged(member.version)
        val roles = change.roles ?: member.roles
        if (!FirmRoleRules.valid(roles)) throw ProblemException(HttpStatus.BAD_REQUEST, "role_unknown", "Unknown firm role")
        if (member.isActive && FirmRoleRules.PARTNER in member.roles && FirmRoleRules.PARTNER !in roles) requireAnotherPartner(caller)
        val team = if (change.team == null) member.team else change.team.trim().ifEmpty { null }
        val updated = memberships.update(member.id, roles, team, member.version) ?: throw RecordChanged(member.version + 1)
        if (updated.roles != member.roles) events.memberChanged(updated, caller.userId)
        log.info("member changed firm={} member={} by={}", caller.firmId, member.id, caller.userId)
        return updated
    }

    /**
     * `inactive` (with an optional handover to another active member) or `active` again, as [MemberKind.machine] allows;
     * anything else is 409 `transition_not_allowed`.
     */
    @Transactional
    fun transition(
        caller: FirmCaller,
        id: String,
        to: String,
        handoverTo: String?,
    ): Membership {
        val member = inFirm(caller, id, memberships::findByIdForUpdate)
        val move = MemberKind.machine.move(MemberKind.statusOf(member), to, FirmMover(caller))
        return if (move.to == INACTIVE) deactivate(caller, member, handoverTo) else reactivate(caller, member)
    }

    private fun deactivate(
        caller: FirmCaller,
        member: Membership,
        handoverTo: String?,
    ): Membership {
        if (FirmRoleRules.PARTNER in member.roles) requireAnotherPartner(caller)
        val handover = handoverTo?.let { handoverMember(caller, member, it) }
        val ended = end(member, handover, caller.userId) ?: throw RecordChanged(member.version)
        val sessionsEnded = sessions.revokeAll(member.userId)
        log.info("member deactivated firm={} member={} by={} sessions={}", caller.firmId, member.id, caller.userId, sessionsEnded)
        return ended
    }

    /**
     * Ends [member] because its account is being deleted: the same record, active-firm reset and
     * `identity.member.deactivated.v1` as a partner's deactivation, without a handover and with the person as actor. The
     * deletion ends the sessions itself. Null when the membership was not active any more.
     */
    @Transactional
    fun endForDeletedAccount(member: Membership): Membership? {
        if (!member.isActive) return null
        MemberKind.automatic.move(MemberKind.statusOf(member), INACTIVE, FirmMover.SYSTEM)
        val ended = end(member, null, member.userId) ?: return null
        log.info("member ended with the account firm={} member={}", member.firmId, member.id)
        return ended
    }

    /** Ends [member] because the firm is being deleted (V48); as the end with an account, with the partner who asked as [actor]. */
    @Transactional
    fun endForDeletedFirm(
        member: Membership,
        actor: UUID,
    ): Membership? {
        if (!member.isActive) return null
        MemberKind.automatic.move(MemberKind.statusOf(member), INACTIVE, FirmMover.SYSTEM)
        return end(member, null, actor)
    }

    /** The one way a membership ends: inactive with the handover, no longer the person's active firm, the event. */
    private fun end(
        member: Membership,
        handover: UUID?,
        actor: UUID,
    ): Membership? {
        val ended = memberships.deactivate(member.id, handover, clock.instant()) ?: return null
        activeFirms.clearIf(member.userId, member.firmId)
        events.memberDeactivated(ended, actor)
        return ended
    }

    private fun reactivate(
        caller: FirmCaller,
        member: Membership,
    ): Membership {
        val active = memberships.reactivate(member.id, null) ?: throw RecordChanged(member.version)
        events.memberJoined(active, caller.userId)
        log.info("member reactivated firm={} member={} by={}", caller.firmId, member.id, caller.userId)
        return active
    }

    /** The handover must be another active member of the same firm (400 `handover_invalid`). */
    private fun handoverMember(
        caller: FirmCaller,
        member: Membership,
        handoverTo: String,
    ): UUID {
        val target = runCatching { UUID.fromString(handoverTo) }.getOrNull()?.let { memberships.findById(it) }
        if (target == null || !isHandoverTarget(target, caller, member)) {
            throw ProblemException(HttpStatus.BAD_REQUEST, "handover_invalid", "Choose another active member")
        }
        return target.id
    }

    private fun isHandoverTarget(
        target: Membership,
        caller: FirmCaller,
        member: Membership,
    ): Boolean = target.firmId == caller.firmId && target.isActive && target.id != member.id

    private fun requireAnotherPartner(caller: FirmCaller) {
        if (memberships.countActivePartners(caller.firmId) <= 1) throw ConflictException(LAST_PARTNER, "The firm needs a partner")
    }

    private fun inFirm(
        caller: FirmCaller,
        id: String,
        load: (UUID) -> Membership?,
    ): Membership {
        val member = runCatching { UUID.fromString(id) }.getOrNull()?.let(load)
        if (member == null || member.firmId != caller.firmId) throw NotFoundException(MEMBER_NOT_FOUND)
        return member
    }

    companion object {
        const val MEMBER_NOT_FOUND = "member_not_found"
        const val LAST_PARTNER = "last_partner"
        const val ACTIVE = MemberKind.ACTIVE
        const val INACTIVE = MemberKind.INACTIVE

        /** Firms are small: one page holds every record of a kind (cursor paging comes later). */
        const val PAGE_LIMIT = 500
    }
}
