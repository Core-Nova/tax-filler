package bg.taxfiller.security

import com.nimbusds.jose.jwk.gen.RSAKeyGenerator
import com.nimbusds.jose.util.Base64URL
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import java.time.Instant

class TokenVerifierTest {
    private val tokens = TestTokens()
    private val verifier = tokens.verifier()

    @Test
    fun `a valid user token becomes a principal`() {
        val p = verifier.verify(tokens.user("user-1", setOf(Role.TAX_USER, Role.ACCOUNTANT)))
        p.subject shouldBe "user-1"
        p.actor shouldBe null
        p.roles shouldBe setOf(Role.TAX_USER, Role.ACCOUNTANT)
        p.auditActor shouldBe "user-1"
        p.sessionId shouldBe "session-test"
    }

    @Test
    fun `a delegated token carries the client as subject and the accountant as actor`() {
        val p = verifier.verify(tokens.delegated("client-1", "acc-9", setOf(Scopes.CASE_READ), setOf(2026)))
        p.subject shouldBe "client-1"
        p.actor shouldBe "acc-9"
        p.auditActor shouldBe "acc-9"
        p.isDelegated shouldBe true
        p.scopes shouldBe setOf(Scopes.CASE_READ)
        p.taxYears shouldBe setOf(2026)
    }

    @Test
    fun `scope is accepted as a list as well as a string`() {
        val base =
            com.nimbusds.jwt.SignedJWT
                .parse(tokens.user("user-1"))
                .jwtClaimsSet
        val asList =
            com.nimbusds.jwt.JWTClaimsSet
                .Builder(base)
                .claim("scope", listOf("openid", "case:read"))
                .build()
        verifier.verify(tokens.sign(asList)).scopes shouldBe setOf("openid", "case:read")
    }

    @Test
    fun `expired tokens are rejected`() {
        // test-quality: allow-clock the verifier checks expiry against the real time (TokenVerifier takes no clock)
        val expired = tokens.user("user-1", expiresAt = Instant.now().minusSeconds(120))
        shouldThrow<InvalidTokenException> { verifier.verify(expired) }
    }

    @Test
    fun `wrong issuer and wrong audience are rejected`() {
        shouldThrow<InvalidTokenException> { verifier.verify(tokens.user("u", issuer = "http://evil.test")) }
        shouldThrow<InvalidTokenException> { verifier.verify(tokens.user("u", audience = "another-api")) }
    }

    @Test
    fun `a token signed with another key is rejected`() {
        val other = RSAKeyGenerator(2048).keyID("test-key").generate()
        val real = tokens.user("user-1")
        val claims =
            com.nimbusds.jwt.SignedJWT
                .parse(real)
                .jwtClaimsSet
        val forged = tokens.sign(claims, other)
        shouldThrow<InvalidTokenException> { verifier.verify(forged) }
    }

    @Test
    fun `an unsigned token with alg none is rejected`() {
        val real = tokens.user("user-1")
        val payload = real.split('.')[1]
        val header = Base64URL.encode("""{"alg":"none","typ":"JWT"}""").toString()
        shouldThrow<InvalidTokenException> { verifier.verify("$header.$payload.") }
    }

    @Test
    fun `garbage is rejected and the error never echoes the token`() {
        val garbage = "not-a-token-secret-value"
        val e = shouldThrow<InvalidTokenException> { verifier.verify(garbage) }
        (e.message ?: "") shouldNotContain garbage
    }

    @Test
    fun `unknown roles are ignored rather than trusted`() {
        val claims =
            com.nimbusds.jwt.JWTClaimsSet
                .Builder(
                    com.nimbusds.jwt.SignedJWT
                        .parse(tokens.user("user-1"))
                        .jwtClaimsSet,
                ).claim("roles", listOf("TAX_USER", "SUPERUSER"))
                .build()
        verifier.verify(tokens.sign(claims)).roles shouldBe setOf(Role.TAX_USER)
    }
}
