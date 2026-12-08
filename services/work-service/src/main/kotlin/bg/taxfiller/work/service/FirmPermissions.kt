package bg.taxfiller.work.service

import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.web.authz.PermissionGuard
import bg.taxfiller.work.model.Caller

/**
 * A second permission on the caller's firm, decided in the service (and recorded like every decision): logging time
 * for another member, reading another member's week. The system holds every one it acts with.
 */
class FirmPermissions(
    private val guard: PermissionGuard,
) {
    /** Whether [caller] holds [permission] in their firm. */
    fun holds(
        caller: Caller,
        permission: String,
    ): Boolean {
        val principal = caller.principal ?: return true
        return guard.allows(principal, Permission.fromKey(permission)!!, firmOf(caller))
    }

    /** As [holds], but a refusal is the guard's 403 (or 404). */
    fun require(
        caller: Caller,
        permission: String,
    ) {
        val principal = caller.principal ?: return
        guard.require(principal, Permission.fromKey(permission)!!, firmOf(caller))
    }

    private fun firmOf(caller: Caller): Resource {
        val firm = caller.firmId.toString()
        return Resource(ResourceTypes.FIRM, firm, owner = null, firm = firm)
    }
}
