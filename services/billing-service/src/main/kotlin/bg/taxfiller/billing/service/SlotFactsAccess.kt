package bg.taxfiller.billing.service

import bg.taxfiller.security.Principal
import bg.taxfiller.security.WorkspaceMembership
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.Subject
import bg.taxfiller.security.authz.Subjects
import bg.taxfiller.web.authz.PermissionGuard
import java.util.UUID

/**
 * Who may read a workspace's slot facts (`GET /v1/workspaces/{id}/slots/{season}/facts`, AC08/AC06): `slots.read` on the
 * workspace, decided here because the record names the taxpayer from the query.
 *
 * - A person in person in their own workspace, or staff: as `GET .../slots` (`ws` kept only when identity-service
 *   confirms membership, [Subjects.ofVerified]); the resource has no owner.
 * - A custodian token (AC05: an actor, no grant, `ws` without `ws_roles`), which filing-service forwards when the
 *   custodian opens a case: the resource is the taxpayer's slot in the workspace (`owner` = `taxpayerId`, `workspace` =
 *   the path id), so the decision's custodian relationship applies (bundle: `slots.read`, accountant tier). Its `ws` is
 *   taken as identity-service signed it: the exchange issued it only to an owner of that workspace for a taxpayer in its
 *   custody, for 5 minutes, and identity's `GET /v1/workspaces/{id}` answers no exchanged token, so asking it again
 *   would refuse every custodian. A custodian token of another workspace is `workspace_mismatch` (403); one without
 *   `taxpayerId`, or for another taxpayer, has no relationship (404). The custodian reaches only this route: every other
 *   slot or billing record has no owner it could match.
 *
 * Every decision is recorded through [guard]; a lost record of a custodian or staff refuses (503 `audit_unavailable`).
 */
class SlotFactsAccess(
    private val guard: PermissionGuard,
    private val membership: WorkspaceMembership,
) {
    fun require(
        principal: Principal,
        workspaceId: UUID,
        taxpayerId: UUID?,
    ) {
        val custodian = isCustodian(principal)
        val subject: Subject = if (custodian) Subjects.of(principal) else Subjects.ofVerified(principal, membership)
        val resource =
            Resource(
                type = SlotResources.WORKSPACE,
                id = workspaceId.toString(),
                owner = taxpayerId?.toString()?.takeIf { custodian },
                workspace = workspaceId.toString(),
            )
        guard.require(subject, listOf(Permission.SLOTS_READ), resource, WORKSPACE_NOT_FOUND)
    }

    private fun isCustodian(principal: Principal): Boolean =
        principal.actor != null && principal.delegationId == null && principal.ws != null && principal.wsRoles.isEmpty()

    private companion object {
        const val WORKSPACE_NOT_FOUND = "workspace_not_found"
    }
}
