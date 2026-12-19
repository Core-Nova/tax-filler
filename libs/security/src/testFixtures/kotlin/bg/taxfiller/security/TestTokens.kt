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

    /** A verifier like the services'; [serviceAudience] is the service's own name, the `aud` of client tokens for it (P06). */
    fun verifier(serviceAudience: String? = null): TokenVerifier =
        TokenVerifier(ImmutableJWKSet<SecurityContext>(jwkSet), issuer, audience, serviceAudience)

    /**
     * A person's token. `amr` and `azp` are what identity-service issues: a staff member signs in to the admin
     * panel with a second factor (`pwd otp mfa`, client `taxfiller-admin`), anyone else to the app (`pwd`,
     * `taxfiller-bff`). [withAmr] sets `amr` explicitly, [withClient] sets `azp`.
     */
    fun user(
        subject: String,
        roles: Set<Role> = setOf(Role.TAX_USER),
        // test-quality: allow-clock the verifier checks expiry against the real time (TokenVerifier takes no clock)
        expiresAt: Instant = Instant.now().plusSeconds(600),
        issuer: String = this.issuer,
        audience: String = this.audience,
    ): String =
        sign(
            baseClaims(subject, roles, expiresAt, issuer, audience)
                .claim("amr", defaultAmr(roles))
                .claim("azp", defaultAzp(roles))
                .build(),
        )

    /** A person's token issued to the client [azp] (null leaves the claim out); `amr` as in [user]. */
    fun withClient(
        subject: String,
        roles: Set<Role>,
        azp: String?,
    ): String {
        // test-quality: allow-clock the verifier checks expiry against the real time (TokenVerifier takes no clock)
        val claims = baseClaims(subject, roles, Instant.now().plusSeconds(600), issuer, audience).claim("amr", defaultAmr(roles))
        if (azp != null) claims.claim("azp", azp)
        return sign(claims.build())
    }

    /** A person's token with the sign-in methods [amr] given (an empty list leaves the claim out). */
    fun withAmr(
        subject: String,
        roles: Set<Role>,
        amr: List<String>,
    ): String {
        // test-quality: allow-clock the verifier checks expiry against the real time (TokenVerifier takes no clock)
        val claims = baseClaims(subject, roles, Instant.now().plusSeconds(600), issuer, audience).claim("azp", defaultAzp(roles))
        if (amr.isNotEmpty()) claims.claim("amr", amr)
        return sign(claims.build())
    }

    /**
     * A firm member's token (AX04): active firm [ws], firm roles [wsRoles] (`ws_roles`), app client, and by default a
     * second factor (every firm role needs one).
     */
    fun member(
        subject: String,
        ws: String,
        wsRoles: List<String>,
        amr: List<String> = listOf("pwd", "otp", "mfa"),
    ): String =
        sign(
            // test-quality: allow-clock the verifier checks expiry against the real time (TokenVerifier takes no clock)
            baseClaims(subject, setOf(Role.ACCOUNTANT), Instant.now().plusSeconds(600), issuer, audience)
                .claim("amr", amr)
                .claim("azp", APP_CLIENT)
                .claim("ws", ws)
                .claim("ws_roles", wsRoles)
                .build(),
        )

    /**
     * A calling service's client-credentials token, shaped like identity-service's (P06): the client is `sub` and `azp`,
     * no roles, no session, the given scopes, and `aud` the one service it was fetched for ([target]; the default is the
     * people's audience, which no real client token carries).
     */
    fun service(
        subject: String,
        scopes: Set<String>,
        target: String = audience,
    ): String =
        sign(
            JWTClaimsSet
                .Builder()
                .subject(subject)
                .issuer(issuer)
                .audience(target)
                // test-quality: allow-clock the verifier checks expiry against the real time (TokenVerifier takes no clock)
                .issueTime(Date.from(Instant.now().minusSeconds(1)))
                // test-quality: allow-clock the verifier checks expiry against the real time (TokenVerifier takes no clock)
                .expirationTime(Date.from(Instant.now().plusSeconds(300)))
                .claim("azp", subject)
                .claim("roles", emptyList<String>())
                .claim("scope", scopes.joinToString(" "))
                .build(),
        )

    /** A token for an accountant acting in a client's case, shaped like the token exchange's; [grantExpiresAt] sets `grant_exp`. */
    fun delegated(
        clientId: String,
        accountantId: String,
        scopes: Set<String>,
        taxYears: Set<Int>,
        // test-quality: allow-clock the verifier checks expiry against the real time (TokenVerifier takes no clock)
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
            // test-quality: allow-clock the verifier checks expiry against the real time (TokenVerifier takes no clock)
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
            // test-quality: allow-clock the verifier checks expiry against the real time (TokenVerifier takes no clock)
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

    private fun defaultAzp(roles: Set<Role>): String = if (Roles.hasStaffRole(roles)) ADMIN_CLIENT else APP_CLIENT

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
            // test-quality: allow-clock the verifier checks expiry against the real time (TokenVerifier takes no clock)
            .issueTime(Date.from(Instant.now().minusSeconds(1)))
            .expirationTime(Date.from(expiresAt))
            .claim("roles", roles.map { it.name })
            .claim("sid", "session-test")

    companion object {
        /** The admin panel's client: staff permissions hold only in its tokens. */
        const val ADMIN_CLIENT = "taxfiller-admin"

        /** The taxpayer app's client (the BFF). */
        const val APP_CLIENT = "taxfiller-bff"
    }
}
