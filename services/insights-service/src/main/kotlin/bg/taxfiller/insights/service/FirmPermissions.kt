package bg.taxfiller.insights.service

import bg.taxfiller.insights.model.FeatureFlags
import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.FirmRole
import bg.taxfiller.security.authz.FirmRoleBundles
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.web.authz.PermissionGuard

/**
 * A second permission on the caller's active firm. [decide] asks the permission guard (and is recorded like every
 * decision): reading another member's day. [roleHolds] only reads the caller's role bundles, as the source services'
 * lists do to leave out what a role does not cover (restricted clients, invoices, AML files, timesheets to approve).
 */
class FirmPermissions(
    private val guard: PermissionGuard,
    private val flags: FeatureFlags,
) {
    /** Whether feature flag [key] is on for the caller's firm (a report behind a flag is 404 while it is off). */
    fun enabled(
        principal: Principal,
        key: String,
    ): Boolean = flags.enabled(key, FirmClaims.firmClaim(principal), principal.wsRoles)

    fun decide(
        principal: Principal,
        permission: Permission,
    ): Boolean {
        val firm = FirmClaims.firmClaim(principal) ?: return false
        return guard.allows(principal, permission, Resource(ResourceTypes.FIRM, firm, owner = null, firm = firm))
    }

    fun roleHolds(
        principal: Principal,
        permission: Permission,
    ): Boolean =
        principal.wsRoles
            .mapNotNull { FirmRole.fromKey(it) }
            .mapNotNull { FirmRoleBundles.BY_ROLE[it] }
            .any { permission in it.permissions }
}
