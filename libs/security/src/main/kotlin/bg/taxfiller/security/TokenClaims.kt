package bg.taxfiller.security

import java.time.Instant
import java.util.Date

/**
 * The one reading of access-token claims issued by identity-service. Each function takes the raw claim
 * value (as any JWT library returns it), so the verifier here and Spring resource servers parse alike.
 */
object TokenClaims {
    /** Claim with the end of the grant a delegated token was exchanged under (identity-service token exchange). */
    const val GRANT_EXPIRES_AT = "grant_exp"

    /** Claim with the countries (ISO 3166-1 alpha-2) the grant of a delegated token covers. */
    const val COUNTRIES = "countries"

    /** The active firm of a firm member or portal contact (AX04). */
    const val WS = "ws"

    /** The roles held in the active firm: firm role keys, or `contact` for a portal contact (AX04). */
    const val WS_ROLES = "ws_roles"

    /** The account tier of the person (AC02): `personal` or `accountant`; on an exchanged token it is in `act`. */
    const val TIER = "tier"

    /** Break-glass session (PV13): `{id, ticket, sub}`. */
    const val BREAK_GLASS = "bg"

    /** `act.sub`: the person acting for the subject, or null for an ordinary token. */
    fun actor(act: Any?): String? = (act as? Map<*, *>)?.get("sub") as? String

    /**
     * The acting person's tier: `act.tier` on an exchanged token (its own `tier` would be the client's), else `tier`.
     * Blank or missing is null (read as personal).
     */
    fun tier(claims: Map<String, Any?>): String? {
        val act = claims["act"] as? Map<*, *>
        val raw = if (act != null) act[TIER] else claims[TIER]
        return (raw as? String)?.takeIf(String::isNotBlank)
    }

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

    /** `ws_roles`: a list of role keys as issued (lower case); anything else is none. */
    fun wsRoles(raw: Any?): Set<String> =
        (raw as? List<*>)
            .orEmpty()
            .filterIsInstance<String>()
            .filter { it.isNotBlank() }
            .toSet()

    /** `countries`: a list of country codes, upper-cased; anything else is none. */
    fun countries(raw: Any?): Set<String> =
        (raw as? List<*>)
            .orEmpty()
            .filterIsInstance<String>()
            .filter { it.isNotBlank() }
            .map { it.uppercase() }
            .toSet()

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
            countries = countries(claims[COUNTRIES]),
            breakGlass = breakGlass(claims[BREAK_GLASS]),
            ws = (claims[WS] as? String)?.takeIf(String::isNotBlank),
            wsRoles = if ((claims[WS] as? String).isNullOrBlank()) emptySet() else wsRoles(claims[WS_ROLES]),
            tier = tier(claims),
            audience = audience(claims["aud"]),
        )

    /** `aud` as a set: a list of strings or one string (RFC 7519, 4.1.3). */
    fun audience(raw: Any?): Set<String> =
        when (raw) {
            is String -> setOf(raw)
            is Collection<*> -> raw.filterIsInstance<String>().toSet()
            else -> emptySet()
        }

    /** The `bg` claim, or null when it is missing or any of its parts is not a non-blank string. */
    fun breakGlass(raw: Any?): BreakGlassClaim? {
        val map = raw as? Map<*, *> ?: return null
        val parts = listOf("id", "ticket", "sub").map { (map[it] as? String)?.takeIf(String::isNotBlank) ?: return null }
        return BreakGlassClaim(parts[0], parts[1], parts[2])
    }
}
