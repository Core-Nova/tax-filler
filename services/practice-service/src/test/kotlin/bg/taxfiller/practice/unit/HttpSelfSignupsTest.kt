package bg.taxfiller.practice.unit

import bg.taxfiller.practice.client.HttpSelfSignups
import bg.taxfiller.practice.model.SelfSignupUnavailableException
import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.ServiceClientCredentials
import bg.taxfiller.security.service.TokenAnswer
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.test.web.client.MockRestServiceServer
import org.springframework.test.web.client.match.MockRestRequestMatchers.header
import org.springframework.test.web.client.match.MockRestRequestMatchers.method
import org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo
import org.springframework.test.web.client.response.MockRestResponseCreators.withStatus
import org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess
import org.springframework.web.client.RestClient
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/**
 * AF56: identity's sign-up read as practice-service makes it: the machine token with scope `signups:read`, the design's
 * answer with or without the optional news consent, 404 and 410 as no sign-up, anything else as unavailable (the event
 * comes again). Made-up values only.
 */
class HttpSelfSignupsTest {
    private val signup = UUID.randomUUID()
    private val user = UUID.randomUUID()
    private val firm = UUID.randomUUID()
    private val builder = RestClient.builder().baseUrl("http://identity.test")
    private val server = MockRestServiceServer.bindTo(builder).build()
    private val clock = Clock.fixed(Instant.parse("2026-12-21T10:00:00Z"), ZoneOffset.UTC)
    private val scopes = mutableListOf<String>()
    private val tokens =
        ClientCredentialsTokens(
            { _, form ->
                scopes += form
                TokenAnswer(200, """{"access_token":"machine-token","expires_in":300}""")
            },
            ServiceClientCredentials("practice-service", "test-only-secret"),
            "signups:read",
            clock,
        )
    private val client = HttpSelfSignups(builder.build(), tokens)

    private fun expect(): org.springframework.test.web.client.ResponseActions =
        server
            .expect(requestTo("http://identity.test/v1/internal/self-signups/$signup"))
            .andExpect(method(HttpMethod.GET))
            .andExpect(header("Authorization", "Bearer machine-token"))

    @Test
    fun `the answer of the design is read, the news consent when sent`() {
        expect().andRespond(
            withSuccess(
                """{"signupId":"$signup","userId":"$user","firmId":"$firm","email":"person@example.test",""" +
                    """"displayName":"Example Person","newsConsent":true,"newsConsentVersion":"news-1"}""",
                MediaType.APPLICATION_JSON,
            ),
        )
        val details = client.read(signup)!!
        details.userId shouldBe user
        details.firmId shouldBe firm
        details.newsConsent shouldBe true
        details.newsConsentVersion shouldBe "news-1"
        details.toString().contains("example.test") shouldBe false
        scopes.single().contains("scope=signups%3Aread") shouldBe true
        server.verify()
    }

    @Test
    fun `an answer without the news consent means none`() {
        expect().andRespond(
            withSuccess(
                """{"signupId":"$signup","userId":"$user","firmId":"$firm","email":"person@example.test"}""",
                MediaType.APPLICATION_JSON,
            ),
        )
        val details = client.read(signup)!!
        details.newsConsent shouldBe null
        details.displayName shouldBe null
    }

    @Test
    fun `gone and unknown sign-ups are none, anything else is unavailable`() {
        expect().andRespond(withStatus(HttpStatus.GONE))
        client.read(signup) shouldBe null
        server.reset()
        expect().andRespond(withStatus(HttpStatus.NOT_FOUND))
        client.read(signup) shouldBe null
        server.reset()
        expect().andRespond(withStatus(HttpStatus.SERVICE_UNAVAILABLE))
        shouldThrow<SelfSignupUnavailableException> { client.read(signup) }
        server.reset()
        expect().andRespond(withSuccess("""{"signupId":"$signup"}""", MediaType.APPLICATION_JSON))
        shouldThrow<SelfSignupUnavailableException> { client.read(signup) }
    }

    @Test
    fun `without a client secret nothing is asked`() {
        shouldThrow<SelfSignupUnavailableException> { HttpSelfSignups(builder.build(), null).read(signup) }
    }
}
