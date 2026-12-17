package bg.taxfiller.engine.model

/**
 * Why no tax-engine endpoint declares a permission (PV06, decided 2026-11-27). tax-engine stores and reads no user data:
 * every call computes on what the caller sends and keeps nothing. The case the data came from is authorized where it
 * is stored, in filing-service (`@Requires` on the case), which then calls here with the caller's own token. A
 * permission here would have no record to decide on (no owner, so only `sub` = `sub`) and would refuse narrower grants
 * that filing-service allows (a delegate with `documents:read` only asks for the required documents).
 * A valid token is still required everywhere except the estimate (`taxfiller.security.public-paths`).
 * Publishing a rule pack is staff work: the pack registry's admin endpoints (CY07, `PackAdminController`) declare
 * `admin.rulepacks.publish`.
 */
object EngineAccess {
    const val STATELESS = "stateless computation on the request body; tax-engine stores and reads no user data"
    const val RULE_PACK = "rule pack data (questions, document fields); no user data"
    const val ANONYMOUS = "public estimate without an account; no case, no principal, no storage"
}
