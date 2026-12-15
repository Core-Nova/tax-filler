package bg.taxfiller.identity.service

import bg.taxfiller.identity.mapper.AccountantMapper
import bg.taxfiller.identity.model.AccountantDecision
import bg.taxfiller.identity.model.AccountantDecisionReason
import bg.taxfiller.identity.model.AccountantQueueEntry
import bg.taxfiller.identity.model.AccountantStatus
import bg.taxfiller.identity.model.Caller
import bg.taxfiller.identity.repository.AccountantProfileRepository
import bg.taxfiller.identity.repository.AdminUserRepository
import bg.taxfiller.security.Role
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

/**
 * Staff decisions on accountant profiles (N01). Approving makes the profile verified and gives the ACCOUNTANT role in
 * the same transaction; rejecting or suspending takes the role away and ends the person's sessions, so they can no
 * longer accept invitations or exchange a token under the grants they hold (`accountant_not_verified`). The grants
 * themselves stay: they are the clients' to end, and a reinstated accountant (approve after a suspension) uses them
 * again. Nobody decides on their own profile. Every call writes an `audit.admin` line (actor, action, target id,
 * outcome), never a name or a registration number.
 */
@Service
class AccountantVerificationService(
    private val profiles: AccountantProfileRepository,
    private val users: AdminUserRepository,
    private val sessions: UserSessions,
    private val audit: AdminAudit,
    private val mapper: AccountantMapper,
    private val clock: Clock,
) {
    fun queue(
        caller: Caller,
        status: AccountantStatus,
    ): List<AccountantQueueEntry> =
        audited(caller, "accountant.list", null) {
            profiles.listByStatus(status.code, QUEUE_LIMIT).map(mapper::toQueueEntry)
        }

    @Transactional
    fun approve(
        caller: Caller,
        userId: UUID,
    ): AccountantQueueEntry =
        audited(caller, "accountant.approve", userId) {
            decide(caller, userId, FROM_APPROVE, AccountantDecision(AccountantStatus.VERIFIED, caller.id, clock.instant(), APPROVED))
            users.replaceRoles(userId, users.roles(userId) + Role.ACCOUNTANT)
            current(userId)
        }

    @Transactional
    fun reject(
        caller: Caller,
        userId: UUID,
        reason: AccountantDecisionReason,
    ): AccountantQueueEntry =
        audited(caller, "accountant.reject", userId) {
            decide(caller, userId, FROM_REJECT, AccountantDecision(AccountantStatus.REJECTED, caller.id, clock.instant(), reason))
            withdrawRole(userId)
            current(userId)
        }

    @Transactional
    fun suspend(
        caller: Caller,
        userId: UUID,
        reason: AccountantDecisionReason,
    ): AccountantQueueEntry =
        audited(caller, "accountant.suspend", userId) {
            decide(caller, userId, FROM_SUSPEND, AccountantDecision(AccountantStatus.SUSPENDED, caller.id, clock.instant(), reason))
            withdrawRole(userId)
            current(userId)
        }

    /**
     * The ACCOUNTANT role through `PUT /admin/users/{id}/roles` (N01): it may be given only with a verified profile
     * (else 409 `accountant_not_verified`: verification goes through approve, never a role tick); taking it away
     * suspends a verified profile (`role_removed`), so the role and the profile never disagree.
     */
    fun alignWithRoles(
        caller: Caller,
        userId: UUID,
        before: Set<Role>,
        after: Set<Role>,
    ) {
        val verified = profiles.isVerified(userId)
        if (Role.ACCOUNTANT in after && Role.ACCOUNTANT !in before && !verified) {
            throw ConflictException("accountant_not_verified", "Verify the accountant profile first")
        }
        if (Role.ACCOUNTANT in before && Role.ACCOUNTANT !in after && verified) {
            profiles.decide(userId, AccountantStatus.SUSPENDED.code, caller.id, clock.instant(), AccountantDecisionReason.ROLE_REMOVED.code)
        }
    }

    private fun decide(
        caller: Caller,
        userId: UUID,
        from: Set<AccountantStatus>,
        decision: AccountantDecision,
    ) {
        if (users.findById(userId) == null) throw NotFoundException("user_not_found")
        val profile = profiles.findForUpdate(userId)?.let(mapper::toModel) ?: throw NotFoundException(PROFILE_NOT_FOUND)
        if (userId == caller.id) throw ConflictException("cannot_decide_own_profile")
        if (profile.status !in from) throw ConflictException("transition_not_allowed")
        profiles.decide(userId, decision.status.code, decision.decidedBy, decision.at, decision.reason.code)
    }

    /** Takes ACCOUNTANT away; a role that is gone must not live on in refresh tokens. */
    private fun withdrawRole(userId: UUID) {
        val roles = users.roles(userId)
        if (Role.ACCOUNTANT !in roles) return
        users.replaceRoles(userId, roles - Role.ACCOUNTANT)
        sessions.revokeAll(userId)
    }

    private fun current(userId: UUID): AccountantQueueEntry = mapper.toQueueEntry(profiles.find(userId)!!)

    private fun <T> audited(
        caller: Caller,
        action: String,
        target: UUID?,
        block: () -> T,
    ): T {
        try {
            return block().also { audit.record(caller.id, action, target, "ok") }
        } catch (e: ProblemException) {
            audit.record(caller.id, action, target, "refused:${e.code}")
            throw e
        }
    }

    private companion object {
        const val QUEUE_LIMIT = 200
        const val PROFILE_NOT_FOUND = AccountantProfileService.PROFILE_NOT_FOUND
        val APPROVED = AccountantDecisionReason.DOCUMENTS_OK
        val FROM_APPROVE = setOf(AccountantStatus.PENDING, AccountantStatus.SUSPENDED)
        val FROM_REJECT = setOf(AccountantStatus.PENDING)
        val FROM_SUSPEND = setOf(AccountantStatus.VERIFIED)
    }
}
