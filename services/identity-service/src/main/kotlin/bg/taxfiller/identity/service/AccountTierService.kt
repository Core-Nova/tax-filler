package bg.taxfiller.identity.service

import bg.taxfiller.identity.mapper.AccountantMapper
import bg.taxfiller.identity.model.AcceptedDocument
import bg.taxfiller.identity.model.AccountTier
import bg.taxfiller.identity.model.AccountantApplication
import bg.taxfiller.identity.model.AccountantDecisionReason
import bg.taxfiller.identity.model.AccountantStatus
import bg.taxfiller.identity.model.DowngradeBlock
import bg.taxfiller.identity.model.TierSummary
import bg.taxfiller.identity.repository.AccountTierRepository
import bg.taxfiller.identity.repository.AccountantProfileRepository
import bg.taxfiller.identity.repository.AdminUserRepository
import bg.taxfiller.security.Role
import bg.taxfiller.web.ConflictException
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

/**
 * Account tiers (AC02). Every account starts personal. **Upgrade**: the person sends an accountant profile (N01); the
 * account becomes `accountant` when staff approve it, never by itself. **Downgrade**: an accountant goes back to personal
 * themselves only when nobody depends on them as an accountant: no client grant they hold is still running (409
 * `downgrade_blocked_active_grants`; the grants are not ended for them: the accountant ends them, or the clients do) and
 * they are no active partner of a firm (409 `downgrade_blocked_firm_partner`). The profile is then suspended with reason
 * `downgraded_by_user` and the ACCOUNTANT role goes, so the tier follows; a new request later starts the upgrade again.
 * Staff downgrade with a reason through the N01 suspend (audited in `audit.admin`); that keeps the grants, as before.
 */
@Service
class AccountTierService(
    private val tiers: AccountTierRepository,
    private val profiles: AccountantProfileRepository,
    private val profileService: AccountantProfileService,
    private val users: AdminUserRepository,
    private val mapper: AccountantMapper,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(AccountTierService::class.java)

    fun summary(userId: UUID): TierSummary {
        val tier = tiers.tierOf(userId)
        return TierSummary(tier, profiles.find(userId)?.let(mapper::toModel), blockOf(userId, tier))
    }

    /** The upgrade request: the N01 profile submission (pending until staff decide), with the accountant terms accepted (V46). */
    fun requestUpgrade(
        userId: UUID,
        application: AccountantApplication,
        accepted: List<AcceptedDocument>,
    ): TierSummary {
        profileService.submit(userId, application, accepted)
        log.info("account tier upgrade requested user={}", userId)
        return summary(userId)
    }

    @Transactional
    fun downgrade(userId: UUID): TierSummary {
        // the profile row is the lock: staff decisions on it wait for this one
        profiles.findForUpdate(userId)
        blockOf(userId, tiers.tierOf(userId))?.let { throw ConflictException(it.code) }
        profiles.decide(userId, AccountantStatus.SUSPENDED.code, userId, clock.instant(), AccountantDecisionReason.DOWNGRADED_BY_USER.code)
        users.replaceRoles(userId, users.roles(userId) - Role.ACCOUNTANT)
        log.info("account tier downgraded user={}", userId)
        return summary(userId)
    }

    private fun blockOf(
        userId: UUID,
        tier: AccountTier,
    ): DowngradeBlock? =
        when {
            tier != AccountTier.ACCOUNTANT -> DowngradeBlock.ALREADY_PERSONAL
            tiers.hasActiveHeldGrants(userId, clock.instant()) -> DowngradeBlock.ACTIVE_GRANTS
            tiers.isActivePartner(userId) -> DowngradeBlock.FIRM_PARTNER
            else -> null
        }
}
