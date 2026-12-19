package bg.taxfiller.identity.service

import bg.taxfiller.identity.event.FirmEventRecorder
import bg.taxfiller.identity.model.Absence
import bg.taxfiller.identity.model.FirmMover
import bg.taxfiller.identity.model.FirmRoleRules
import bg.taxfiller.identity.model.InviteKind
import bg.taxfiller.identity.repository.AbsenceRepository
import bg.taxfiller.identity.repository.FirmInvitationRepository
import bg.taxfiller.identity.repository.MembershipRepository
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

/**
 * What account deletion does to the person's firms (AX04). Every active membership ends through [MemberService]'s own
 * path (`identity.member.deactivated.v1`, no handover, the person as actor); their absences are removed like an
 * explicit removal (`identity.member.absence_removed.v1`); an absence of someone else they cover is removed and set
 * again with the same dates and no cover (there is no edit: a change is a removal and a new absence); open firm
 * invitations sent to their address are cancelled. A firm keeps an active partner while it has other active members:
 * the last partner of such a firm is refused (409 `last_partner`) until they make another member partner. The sole
 * active member of a firm may leave it; the firm then has no active member. Ids and counts only in the log.
 */
@Service
class MembershipErasureService(
    private val memberships: MembershipRepository,
    private val members: MemberService,
    private val absences: AbsenceRepository,
    private val invitations: FirmInvitationRepository,
    private val events: FirmEventRecorder,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(MembershipErasureService::class.java)

    /**
     * Refuses (409 `last_partner`) when [userId] is the last active partner of a firm where others are still active. Runs
     * before the deletion writes anything; the partners' rows stay locked until the deletion's transaction ends. The refusal
     * leaves that transaction to commit (it keeps the count of wrong passwords), hence no rollback for it here.
     */
    @Transactional(noRollbackFor = [ProblemException::class])
    fun requireNoFirmLeftWithoutPartner(userId: UUID) {
        val blocked =
            memberships
                .listByUser(userId)
                .any { it.isActive && FirmRoleRules.PARTNER in it.roles && leavesOthersWithoutPartner(it.firmId) }
        if (blocked) throw ConflictException(MemberService.LAST_PARTNER, LAST_PARTNER_TITLE)
    }

    /** Ends the person's memberships, absences and covers, and cancels the firm invitations sent to [emailHash]. Repeatable. */
    @Transactional
    fun leaveAll(
        userId: UUID,
        emailHash: String,
    ) {
        val own = memberships.listByUser(userId)
        val ended = own.filter { it.isActive }.mapNotNull { members.endForDeletedAccount(it) }
        val ownIds = own.map { it.id }.toSet()
        val released = own.flatMap { absences.listInvolving(it.id) }.distinctBy { it.id }.count { release(it, ownIds, userId) }
        // the table's open ones, expired or not: the move InviteKind serves as `withdraw`
        InviteKind.automatic.move(InviteKind.OPEN, InviteKind.CANCELLED, FirmMover.SYSTEM)
        val cancelled = invitations.cancelOpenTo(emailHash)
        log.info(
            "firms left with the account user={} memberships={} absences={} invitations={}",
            userId,
            ended.size,
            released,
            cancelled,
        )
    }

    private fun leavesOthersWithoutPartner(firmId: UUID): Boolean =
        memberships.lockActivePartners(firmId) <= 1 && memberships.countActive(firmId) > 1

    /** Removes [absence] as an explicit removal does; one the person only covered is set again without the cover. */
    private fun release(
        absence: Absence,
        own: Set<UUID>,
        actor: UUID,
    ): Boolean {
        // of two deletions at once only the one that deleted the row announces it
        if (!absences.delete(absence.id)) return false
        events.absenceRemoved(absence, actor)
        if (absence.membershipId !in own) setAgainWithoutCover(absence, actor)
        return true
    }

    private fun setAgainWithoutCover(
        absence: Absence,
        actor: UUID,
    ) {
        val absent = memberships.findById(absence.membershipId) ?: return
        val again = absence.copy(id = UUID.randomUUID(), coverMembershipId = null, version = 1, createdAt = clock.instant())
        absences.insert(again)
        events.absenceSet(again, absent.userId, null, actor)
    }

    private companion object {
        const val LAST_PARTNER_TITLE = "The firm needs a partner"
    }
}
