package bg.taxfiller.identity.service

import bg.taxfiller.identity.model.AccountTier
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.model.MyWorkspace
import bg.taxfiller.identity.repository.AccountTierRepository
import bg.taxfiller.identity.repository.WorkspaceRepository
import bg.taxfiller.web.NotFoundException
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/**
 * Workspaces (AC03): the person's own workspace and the firms they work in. The token's `ws` is the active firm while
 * that membership is active (AX04, unchanged); otherwise, with flag `identity.own_workspace_claim` on, an accountant's own
 * workspace. `ws` is a claim, not a proof: whoever decides on it checks membership (here [find], elsewhere libs/security
 * `WorkspaceClaims.verified`).
 */
@Service
class WorkspaceService(
    private val workspaces: WorkspaceRepository,
    private val firms: FirmService,
    private val tiers: AccountTierRepository,
    private val flags: FeatureFlags,
) {
    /** My workspaces, own one first, with the one the next token names as `ws` marked active. */
    @Transactional(readOnly = true)
    fun mine(userId: UUID): List<MyWorkspace> {
        val active = claimedWorkspace(userId)
        return workspaces.listOf(userId).map { it.copy(active = it.id == active) }
    }

    /** One of my workspaces; 404 `workspace_not_found` when I am not a member (or it does not exist). */
    @Transactional(readOnly = true)
    fun find(
        userId: UUID,
        workspaceId: UUID,
    ): MyWorkspace {
        val found = workspaces.findOf(userId, workspaceId) ?: throw NotFoundException(WORKSPACE_NOT_FOUND)
        return found.copy(active = found.id == claimedWorkspace(userId))
    }

    /**
     * The own workspace to put into the token as `ws` when no firm is active: only with the flag on and on the accountant
     * tier (a personal account keeps an own workspace after a downgrade, but no token names it).
     */
    @Transactional(readOnly = true)
    fun ownClaim(userId: UUID): UUID? {
        if (!flags.enabled(FeatureFlags.OWN_WORKSPACE_CLAIM)) return null
        if (tiers.tierOf(userId) != AccountTier.ACCOUNTANT) return null
        return workspaces.ownOf(userId)
    }

    /** What the next token names as `ws`: the active firm (as a member or a portal contact), else [ownClaim]. */
    private fun claimedWorkspace(userId: UUID): UUID? = firms.activeWorkspace(userId)?.firmId ?: ownClaim(userId)

    companion object {
        const val WORKSPACE_NOT_FOUND = "workspace_not_found"
    }
}
