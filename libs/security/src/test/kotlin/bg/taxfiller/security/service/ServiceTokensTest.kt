package bg.taxfiller.security.service

import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.Base64

class ServiceTokensTest {
    private class MutableClock(
        var now: Instant,
    ) : Clock() {
        override fun getZone() = ZoneOffset.UTC

        override fun withZone(zone: java.time.ZoneId?) = this

        override fun instant() = now
    }

    private class FakeEndpoint(
        var answer: (Int) -> TokenAnswer,
    ) : TokenEndpoint {
        val forms = mutableListOf<String>()
        val credentials = mutableListOf<String>()

        override fun post(
            basicCredentials: String,
            form: String,
        ): TokenAnswer {
            credentials += basicCredentials
            forms += form
            return answer(forms.size)
        }
    }

    private val clock = MutableClock(Instant.parse("2026-12-18T10:00:00Z"))
    private val client = ServiceClientCredentials("taxfiller-filing-service", "s3cret&x")

    private fun ok(n: Int) = TokenAnswer(200, """{"access_token":"tok-$n","expires_in":300,"token_type":"Bearer"}""")

    @Test
    fun `asks for client credentials with one scope and Basic credentials, form-encoded first`() {
        val endpoint = FakeEndpoint(::ok)
        ClientCredentialsTokens(endpoint, client, "deadlines:read", clock).token() shouldBe "tok-1"
        endpoint.forms.single() shouldBe "grant_type=client_credentials&scope=deadlines%3Aread"
        String(Base64.getDecoder().decode(endpoint.credentials.single())) shouldBe "taxfiller-filing-service:s3cret%26x"
    }

    @Test
    fun `keeps the token until 30 seconds before it expires, then fetches a new one`() {
        val endpoint = FakeEndpoint(::ok)
        val tokens = ClientCredentialsTokens(endpoint, client, "deadlines:read", clock)
        tokens.token() shouldBe "tok-1"
        clock.now = clock.now.plus(Duration.ofSeconds(269))
        tokens.token() shouldBe "tok-1"
        clock.now = clock.now.plus(Duration.ofSeconds(1))
        tokens.token() shouldBe "tok-2"
    }

    @Test
    fun `a refused token is forgotten, a newer one is kept`() {
        val endpoint = FakeEndpoint(::ok)
        val tokens = ClientCredentialsTokens(endpoint, client, "deadlines:read", clock)
        tokens.token()
        tokens.discard("tok-1")
        tokens.token() shouldBe "tok-2"
        tokens.discard("tok-1")
        tokens.token() shouldBe "tok-2"
    }

    @Test
    fun `a refusal or an unreadable answer is unavailable, without the body`() {
        val refused = ClientCredentialsTokens(FakeEndpoint { TokenAnswer(401, "secret-body") }, client, "x:y", clock)
        val e = shouldThrow<ServiceTokenUnavailableException> { refused.token() }
        e.reason shouldBe "token_http_401"
        e.message.orEmpty() shouldNotContain "secret-body"
        val garbled = ClientCredentialsTokens(FakeEndpoint { TokenAnswer(200, "not json") }, client, "x:y", clock)
        shouldThrow<ServiceTokenUnavailableException> { garbled.token() }.reason shouldBe "token_unreadable"
        val empty = ClientCredentialsTokens(FakeEndpoint { TokenAnswer(200, "{}") }, client, "x:y", clock)
        shouldThrow<ServiceTokenUnavailableException> { empty.token() }.reason shouldBe "token_unreadable"
    }

    @Test
    fun `needs a scope and a secret, and never shows the secret`() {
        shouldThrow<IllegalArgumentException> { ClientCredentialsTokens(FakeEndpoint(::ok), client, " ", clock) }
        shouldThrow<IllegalArgumentException> {
            ClientCredentialsTokens(FakeEndpoint(::ok), ServiceClientCredentials("c", ""), "x:y", clock)
        }
        client.toString() shouldNotContain "s3cret"
    }
}
