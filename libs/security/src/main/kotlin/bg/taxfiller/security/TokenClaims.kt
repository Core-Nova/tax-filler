package bg.taxfiller.security

/**
 * The one reading of access-token claims issued by identity-service. Each function takes the raw claim
 * value (as any JWT library returns it), so the verifier here and Spring resource servers parse alike.
 */
object TokenClaims {
    /** `act.sub`: the person acting for the subject, or null for an ordinary token. */
    fun actor(act: Any?): String? = (act as? Map<*, *>)?.get("sub") as? String

    /** `roles`: a list of names; names the catalogue does not know are dropped. */
    fun roles(raw: Any?): Set<Role> =
        (raw as? List<*>)
            .orEmpty()
            .filterIsInstance<String>()
            .mapNotNull { Roles.fromName(it) }
            .toSet()

    /** `scope`: the standard form is one space-separated string; some issuers, ours included, send a list. */
    fun scopes(raw: Any?): Set<String> =
        when (raw) {
            is String -> raw.split(' ')
            is List<*> -> raw.filterIsInstance<String>()
            else -> emptyList()
        }.filter { it.isNotBlank() }.toSet()

    /** `tax_years`: a list of numbers; anything else is no years. */
    fun taxYears(raw: Any?): Set<Int> = (raw as? List<*>)?.mapNotNull { (it as? Number)?.toInt() }?.toSet() ?: emptySet()
}
