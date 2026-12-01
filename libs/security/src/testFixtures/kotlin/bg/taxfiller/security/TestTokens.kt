package bg.taxfiller.security

import com.nimbusds.jose.JOSEObjectType
import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.RSASSASigner
import com.nimbusds.jose.jwk.JWKSet
import com.nimbusds.jose.jwk.RSAKey
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator
import com.nimbusds.jose.jwk.source.ImmutableJWKSet
import com.nimbusds.jose.proc.SecurityContext
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import java.time.Instant
import java.util.Date

/**
 * Issues signed tokens for tests with a throwaway key, and a [TokenVerifier] that trusts that key.
 * Test code only; never on a production classpath.
 */
class TestTokens(
    val issuer: String = "http://identity.test",
    val audience: String = "taxfiller-api",
) {
    val key: RSAKey = RSAKeyGenerator(2048).keyID("test-key").generate()
    private val signer = RSASSASigner(key)

    val jwkSet: JWKSet = JWKSet(key.toPublicJWK())

    fun verifier(): TokenVerifier = TokenVerifier(ImmutableJWKSet<SecurityContext>(jwkSet), issuer, audience)

    /**
     * A person's token. `amr` is what identity-service issues a staff member (who must use a second factor):
     * `pwd otp mfa` when [roles] hold a staff role, else `pwd`; [withAmr] sets it explicitly.
     */
    fun user(
        subject: String,
        roles: Set<Role> = setOf(Role.TAX_USER),
        expiresAt: Instant = Instant.now().plusSeconds(600),
        issuer: String = this.issuer,
        audience: String = this.audience,
    ): String = sign(baseClaims(subject, roles, expiresAt, issuer, audience).claim("amr", defaultAmr(roles)).build())

    /** A person's token with the sign-in methods [amr] given (an empty list leaves the claim out). */
    fun withAmr(
        subject: String,
        roles: Set<Role>,
        amr: List<String>,
    ): String {
        val claims = baseClaims(subject, roles, Instant.now().plusSeconds(600), issuer, audience)
        if (amr.isNotEmpty()) claims.claim("amr", amr)
        return sign(claims.build())
    }

    /** A token for a calling service (a machine subject) with the given scopes and no roles. */
    fun service(
        subject: String,
        scopes: Set<String>,
    ): String =
        sign(
            baseClaims(subject, emptySet(), Instant.now().plusSeconds(300), issuer, audience)
                .claim("scope", scopes.joinToString(" "))
                .build(),
        )

    /** A token for an accountant acting in a client's case, shaped like the token exchange's; [grantExpiresAt] sets `grant_exp`. */
    fun delegated(
        clientId: String,
        accountantId: String,
        scopes: Set<String>,
        taxYears: Set<Int>,
        expiresAt: Instant = Instant.now().plusSeconds(300),
        grantExpiresAt: Instant? = null,
    ): String =
        sign(
            baseClaims(clientId, setOf(Role.TAX_USER), expiresAt, issuer, audience)
                .claim("act", mapOf("sub" to accountantId))
                .claim("scope", scopes.joinToString(" "))
                .claim("tax_years", taxYears.toList())
                .claim("delegation_id", "dlg-test")
                .claim("amr", listOf("pwd"))
                .apply { grantExpiresAt?.let { claim(TokenClaims.GRANT_EXPIRES_AT, it.epochSecond) } }
                .build(),
        )

    /** A delegated token (year 2026) under the grant [grantId] (claim `delegation_id`), for revoked-grant tests. */
    fun delegatedUnder(
        grantId: String,
        clientId: String,
        accountantId: String,
        scopes: Set<String>,
    ): String =
        sign(
            baseClaims(clientId, setOf(Role.TAX_USER), Instant.now().plusSeconds(300), issuer, audience)
                .claim("act", mapOf("sub" to accountantId))
                .claim("scope", scopes.joinToString(" "))
                .claim("tax_years", listOf(2026))
                .claim("delegation_id", grantId)
                .claim("amr", listOf("pwd"))
                .build(),
        )

    /** A delegated token (scope `case:read`, year 2026) whose grant covers [countries] (claim `countries`). */
    fun delegatedIn(
        countries: List<String>,
        clientId: String,
        accountantId: String,
    ): String =
        sign(
            baseClaims(clientId, setOf(Role.TAX_USER), Instant.now().plusSeconds(300), issuer, audience)
                .claim("act", mapOf("sub" to accountantId))
                .claim("scope", "case:read")
                .claim("tax_years", listOf(2026))
                .claim("delegation_id", "dlg-test")
                .claim(TokenClaims.COUNTRIES, countries)
                .build(),
        )

    fun sign(
        claims: JWTClaimsSet,
        signingKey: RSAKey = key,
    ): String {
        val header =
            JWSHeader
                .Builder(JWSAlgorithm.RS256)
                .keyID(signingKey.keyID)
                .type(JOSEObjectType.JWT)
                .build()
        return SignedJWT(header, claims).apply { sign(if (signingKey === key) signer else RSASSASigner(signingKey)) }.serialize()
    }

    private fun defaultAmr(roles: Set<Role>): List<String> = if (Roles.hasStaffRole(roles)) listOf("pwd", "otp", "mfa") else listOf("pwd")

    private fun baseClaims(
        subject: String,
        roles: Set<Role>,
        expiresAt: Instant,
        issuer: String,
        audience: String,
    ): JWTClaimsSet.Builder =
        JWTClaimsSet
            .Builder()
            .subject(subject)
            .issuer(issuer)
            .audience(audience)
            .issueTime(Date.from(Instant.now().minusSeconds(1)))
            .expirationTime(Date.from(expiresAt))
            .claim("roles", roles.map { it.name })
            .claim("sid", "session-test")
}
