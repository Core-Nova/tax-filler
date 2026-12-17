package bg.taxfiller.security

import java.util.UUID

/**
 * The `ws` claim read as a firm (AC04 follow-up). A firm workspace always carries `ws_roles`; an accountant's own solo
 * workspace (flag `identity.own_workspace_claim`) and a custodian workspace carry `ws` without them. So `ws` is a firm
 * only when `ws_roles` is present: a service that looks up a firm, opens firm records, keeps per-firm settings or targets
 * a flag by firm goes through this object, never through `principal.ws` directly.
 */
object FirmClaims {
    /** The firm id as the claim holds it: `ws` when `ws_roles` is present, else null (no ws, or a solo workspace). */
    fun firmClaim(principal: Principal): String? = principal.ws?.takeIf { principal.wsRoles.isNotEmpty() }

    /** The firm of the token as a UUID; null without `ws_roles` or when `ws` is not a UUID. Do not decide on it alone. */
    fun firmOrNull(principal: Principal): UUID? = firmClaim(principal)?.let { runCatching { UUID.fromString(it) }.getOrNull() }
}
