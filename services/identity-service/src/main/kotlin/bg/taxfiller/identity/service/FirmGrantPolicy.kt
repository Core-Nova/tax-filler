package bg.taxfiller.identity.service

import bg.taxfiller.identity.model.AccountTier
import bg.taxfiller.identity.model.DelegationGrant
import bg.taxfiller.identity.model.FirmRoleRules
import bg.taxfiller.identity.model.GranteeKind
import bg.taxfiller.identity.repository.AccountTierRepository
import bg.taxfiller.identity.repository.ActiveFirmRepository
import bg.taxfiller.identity.repository.MembershipRepository
import bg.taxfiller.identity.repository.UserRepository
import bg.taxfiller.security.Role
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.web.ForbiddenException
import org.springframework.stereotype.Service
import java.util.UUID

/** Who receives a grant when an invitation is accepted: the accountant, or (for `forFirm`) their active firm. */
data class Grantee(
    val kind: GranteeKind,
    val firmId: UUID?,
)

/**
 * The firm side of delegation (AX04): who may accept a grant for a firm, which firm's grants a person holds, who may
 * use a firm grant in the token exchange and who may end one. A grant to a firm is used by its working members
 * (partner, accountant, assistant); a deactivated member is refused like a revoked grant.
 */
@Service
class FirmGrantPolicy(
    private val memberships: MembershipRepository,
    private val activeFirms: ActiveFirmRepository,
    private val users: UserRepository,
    private val accountants: AccountantVerification,
    private val tiers: AccountTierRepository,
) {
    /**
     * For a grant to oneself a verified accountant profile (else 403 `accountant_not_verified`, N01), the ACCOUNTANT
     * role and the accountant tier (else 403 `tier_required`, AC04) are needed; for a grant to the firm an active firm in which one is a partner or an accountant. Anything else
     * is 403 `permission_missing`.
     */
    fun granteeFor(
        userId: UUID,
        forFirm: Boolean,
    ): Grantee {
        if (!forFirm) {
            accountantDenial(userId)?.let { throw ForbiddenException(it.code) }
            return Grantee(GranteeKind.ACCOUNTANT, null)
        }
        val firmId = heldFirm(userId) ?: throw ForbiddenException(DenyReason.PERMISSION_MISSING.code)
        val roles = memberships.activeOf(userId, firmId)?.roles.orEmpty()
        if (roles.none { it in FirmRoleRules.GRANT_ACCEPTERS }) throw ForbiddenException(DenyReason.PERMISSION_MISSING.code)
        return Grantee(GranteeKind.FIRM, firmId)
    }

    /** The user's active firm when their membership of it is active: its grants are the ones they hold as a member. */
    fun heldFirm(userId: UUID): UUID? = activeFirms.of(userId)?.takeIf { memberships.activeOf(userId, it) != null }

    /** Whether [userId] may present the grant at the token exchange at all (else it is not found for them). */
    fun isHolder(
        grant: DelegationGrant,
        userId: UUID,
    ): Boolean =
        when (grant.granteeKind) {
            GranteeKind.ACCOUNTANT -> grant.accountantUserId == userId
            GranteeKind.FIRM -> grant.firmId?.let { memberships.findByFirmAndUser(it, userId) } != null
        }

    /**
     * Why a holder may not act under the grant now, or null: an accountant grant needs a verified accountant profile
     * (`accountant_not_verified`, N01), the ACCOUNTANT role (`permission_missing`) and the accountant tier
     * (`tier_required`, the catalogue condition `tierAccountant`, AC04); a firm grant an active
     * membership (`grant_expired`, as a revoked grant) with a working role
     * (`permission_missing`).
     */
    fun useDenial(
        grant: DelegationGrant,
        userId: UUID,
    ): DenyReason? {
        if (grant.granteeKind == GranteeKind.ACCOUNTANT) return accountantDenial(userId)
        val member = grant.firmId?.let { memberships.findByFirmAndUser(it, userId) } ?: return DenyReason.NOT_FOUND
        if (!member.isActive) return DenyReason.GRANT_EXPIRED
        return if (member.roles.any { it in FirmRoleRules.GRANT_USERS }) null else DenyReason.PERMISSION_MISSING
    }

    /**
     * Why [userId] may not work as an accountant on their own account, or null. The account tier (AC02) is the
     * catalogue condition `tierAccountant` (AC04): read here from the account row, as the token's `tier` would be, and
     * refused with `tier_required`.
     */
    private fun accountantDenial(userId: UUID): DenyReason? =
        when {
            !accountants.isVerified(userId) -> DenyReason.ACCOUNTANT_NOT_VERIFIED
            Role.ACCOUNTANT !in users.roles(userId) -> DenyReason.PERMISSION_MISSING
            tiers.tierOf(userId) != AccountTier.ACCOUNTANT -> DenyReason.TIER_REQUIRED
            else -> null
        }

    /** Whether [userId] is an active partner of the firm that holds [grant] (a partner may end the firm's grants). */
    fun isFirmPartner(
        grant: DelegationGrant,
        userId: UUID,
    ): Boolean {
        if (grant.granteeKind != GranteeKind.FIRM) return false
        val member = grant.firmId?.let { memberships.activeOf(userId, it) } ?: return false
        return FirmRoleRules.PARTNER in member.roles
    }
}
