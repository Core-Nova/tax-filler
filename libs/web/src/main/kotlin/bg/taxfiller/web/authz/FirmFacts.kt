package bg.taxfiller.web.authz

import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.Subject

/**
 * The firm part of a decision's context (AX04): what the service knows that the token does not. [inactiveMembers] are
 * subs deactivated since their token was issued, [restrictedClients] restricted client ids with the subs assigned to
 * them, [portalAccess] a contact's portal permissions per client.
 */
data class FirmContext(
    val inactiveMembers: Set<String> = emptySet(),
    val restrictedClients: Map<String, Set<String>> = emptyMap(),
    val portalAccess: Map<String, Map<String, Set<Permission>>> = emptyMap(),
)

/**
 * Where [PermissionGuard] reads the [FirmContext] for a decision on a firm record (one with `firm` set). A service
 * that owns or projects memberships and client access provides one bean; without it firm decisions see no facts.
 */
fun interface FirmFacts {
    fun of(
        subject: Subject,
        resource: Resource,
    ): FirmContext

    companion object {
        val NONE: FirmFacts = FirmFacts { _, _ -> FirmContext() }
    }
}
