package bg.taxfiller.security

import java.util.UUID

/**
 * Whether a person belongs to a workspace, answered from a source the service trusts (its own membership projection, or
 * identity-service's `GET /v1/workspaces/{id}`), never from the token itself.
 */
fun interface WorkspaceMembership {
    fun isMember(
        workspaceId: UUID,
        personId: String,
    ): Boolean
}

/**
 * The `ws` claim (AC03): the workspace the token was issued for, a firm (AX04) or an accountant's own workspace. It is a
 * claim, not a proof: identity-service puts it in, but no service may widen access on it alone. Until AC04 it is
 * informational everywhere (services authorize on `sub`); a service that does decide on it calls [verified] with its own
 * [WorkspaceMembership], or decides through the shared decision function, whose firm rules check membership
 * (`FirmFacts.inactiveMembers`).
 */
object WorkspaceClaims {
    /** The `ws` claim as a workspace id; null when the token has none or it is not a UUID. Do not decide on it alone. */
    fun claimed(principal: Principal): UUID? = principal.ws?.let { runCatching { UUID.fromString(it) }.getOrNull() }

    /**
     * The claimed workspace only when [membership] confirms that the acting person belongs to it: `act.sub` on an
     * exchanged token (the accountant working for a client), else `sub`. Null otherwise.
     */
    fun verified(
        principal: Principal,
        membership: WorkspaceMembership,
    ): UUID? = claimed(principal)?.takeIf { membership.isMember(it, principal.auditActor) }
}
