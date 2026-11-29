package bg.taxfiller.security

import java.time.Instant
import java.util.Date

/**
 * The one reading of access-token claims issued by identity-service. Each function takes the raw claim
 * value (as any JWT library returns it), so the verifier here and Spring resource servers parse alike.
 */
object TokenClaims {
    /** Claim with the end of the grant a delegated token was exchanged under. Not issued by identity-service yet. */
    const val GRANT_EXPIRES_AT = "grant_exp"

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

    /** `amr`: the sign-in methods (RFC 8176), a list of names; missing means none, so no second factor. */
    fun amr(raw: Any?): Set<String> = scopes(raw)

    /**
     * `grant_exp`: seconds since the epoch, as JWT dates are; libraries that convert dates give an [Instant] or a
     * [Date]. Missing or unreadable means the grant has no end.
     */
    fun instant(raw: Any?): Instant? =
        when (raw) {
            is Instant -> raw
            is Date -> raw.toInstant()
            is Number -> Instant.ofEpochSecond(raw.toLong())
            else -> null
        }

    /** The [Principal] of a claim set, as a JWT library hands it over (name to raw value). */
    fun principal(claims: Map<String, Any?>): Principal =
        Principal(
            subject = claims["sub"] as? String ?: throw InvalidTokenException("token has no subject"),
            actor = actor(claims["act"]),
            roles = roles(claims["roles"]),
            scopes = scopes(claims["scope"]),
            taxYears = taxYears(claims["tax_years"]),
            sessionId = claims["sid"] as? String,
            delegationId = claims["delegation_id"] as? String,
            amr = amr(claims["amr"]),
            azp = claims["azp"] as? String,
            grantExpiresAt = instant(claims[GRANT_EXPIRES_AT]),
        )
}
