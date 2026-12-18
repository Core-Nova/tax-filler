package bg.taxfiller.identity.service

import bg.taxfiller.identity.event.FirmEventRecorder
import bg.taxfiller.identity.model.Absence
import bg.taxfiller.identity.model.AbsenceRequest
import bg.taxfiller.identity.model.AbsenceView
import bg.taxfiller.identity.model.FirmCaller
import bg.taxfiller.identity.model.FirmRoleRules
import bg.taxfiller.identity.model.Membership
import bg.taxfiller.identity.repository.AbsenceRepository
import bg.taxfiller.identity.repository.MembershipRepository
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.security.authz.FirmRole
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

/**
 * Absences of the firm's members (AX04): dates and who covers, never a reason. Every member reads them; a member sets
 * and removes their own, and whoever holds `firm.members.manage` (the partner) anyone's; anyone else gets 403
 * `permission_missing`. Setting one publishes `identity.member.absence_set.v1`, removing one
 * `identity.member.absence_removed.v1` (AF05). There is no edit: a change is a removal and a new absence.
 */
@Service
class AbsenceService(
    private val absences: AbsenceRepository,
    private val memberships: MembershipRepository,
    private val events: FirmEventRecorder,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(AbsenceService::class.java)

    /** The firm's absences, each with whether the caller may remove it. */
    @Transactional(readOnly = true)
    fun list(caller: FirmCaller): List<AbsenceView> {
        val owners = memberships.listByFirm(caller.firmId, MemberService.PAGE_LIMIT).associate { it.id to it.userId }
        return absences
            .listByFirm(caller.firmId, MemberService.PAGE_LIMIT)
            .map { AbsenceView(it, mayChange(caller, owners[it.membershipId])) }
    }

    @Transactional
    fun create(
        caller: FirmCaller,
        request: AbsenceRequest,
    ): AbsenceView {
        val member = memberships.findById(request.membershipId)
        if (member == null || member.firmId != caller.firmId) throw NotFoundException(MemberService.MEMBER_NOT_FOUND)
        requireMayChange(caller, member.userId)
        if (request.endsOn.isBefore(request.startsOn)) throw invalid("absence_dates_invalid", "The end is before the start")
        val covering = request.coverMembershipId?.let { coverOf(member, it) }
        val absence =
            Absence(
                id = UUID.randomUUID(),
                firmId = caller.firmId,
                membershipId = member.id,
                startsOn = request.startsOn,
                endsOn = request.endsOn,
                coverMembershipId = request.coverMembershipId,
                version = 1,
                createdBy = caller.userId,
                createdAt = clock.instant(),
            )
        absences.insert(absence)
        events.absenceSet(absence, member.userId, covering?.userId, caller.userId)
        log.info("absence set firm={} absence={} member={}", caller.firmId, absence.id, member.id)
        return AbsenceView(absence, mayRemove = true)
    }

    /** Removes an absence of the caller's firm; another firm's (or an unknown id) is 404 `absence_not_found`. */
    @Transactional
    fun delete(
        caller: FirmCaller,
        id: String,
    ) {
        val absence = runCatching { UUID.fromString(id) }.getOrNull()?.let { absences.findById(it) }
        if (absence == null || absence.firmId != caller.firmId) throw NotFoundException(ABSENCE_NOT_FOUND)
        val owner = memberships.findById(absence.membershipId)?.userId
        requireMayChange(caller, owner)
        // one event per absence: of two removals at once only the one that deleted the row announces it
        if (!absences.delete(absence.id)) throw NotFoundException(ABSENCE_NOT_FOUND)
        events.absenceRemoved(absence, caller.userId)
        log.info("absence removed firm={} absence={}", caller.firmId, absence.id)
    }

    /**
     * The membership [coverId], another active member of [member]'s firm; anything else is 400 `cover_invalid`. A member
     * whose only role is read-only cannot take over tasks or the inbox: 400 `cover_read_only` (AF05).
     */
    private fun coverOf(
        member: Membership,
        coverId: UUID,
    ): Membership {
        val cover =
            memberships.findById(coverId)?.takeIf { it.firmId == member.firmId && it.isActive && it.id != member.id }
                ?: throw invalid("cover_invalid", "Choose another active member to cover")
        if (cover.roles.all { it == FirmRole.READ_ONLY.key }) throw invalid("cover_read_only", "A read-only member cannot cover")
        return cover
    }

    /** Whether the caller may set or remove an absence of the member whose account is [memberUserId]. */
    fun mayChange(
        caller: FirmCaller,
        memberUserId: UUID?,
    ): Boolean = memberUserId == caller.userId || FirmRoleRules.holds(caller.roles, Permission.FIRM_MEMBERS_MANAGE)

    private fun requireMayChange(
        caller: FirmCaller,
        memberUserId: UUID?,
    ) {
        if (!mayChange(caller, memberUserId)) throw ForbiddenException(DenyReason.PERMISSION_MISSING.code)
    }

    private fun invalid(
        code: String,
        title: String,
    ) = ProblemException(HttpStatus.BAD_REQUEST, code, title)

    companion object {
        const val ABSENCE_NOT_FOUND = "absence_not_found"
    }
}
