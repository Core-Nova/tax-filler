package bg.taxfiller.identity

import bg.taxfiller.identity.config.ClientsConfig
import bg.taxfiller.identity.service.UserSessions
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic
import org.springframework.test.web.servlet.MvcResult
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.web.util.UriComponentsBuilder
import java.security.MessageDigest
import java.time.Duration
import java.util.Base64
import java.util.UUID

/**
 * G10: the phone app as a public client. Authorization code with PKCE (S256 only), exact redirect URIs, refresh tokens that
 * rotate with reuse detection, revocation at sign-out; all by `client_id` alone, never a secret.
 */
class NativeClientTest : IdentityTestBase() {
    @Autowired lateinit var sessions: UserSessions

    private val appRedirect = "taxfiller://auth/callback"

    private val clientId get() = props.clients.mobile.id

    private data class Pkce(
        val verifier: String,
        val challenge: String,
    )

    private fun pkce(): Pkce {
        val verifier = Base64.getUrlEncoder().withoutPadding().encodeToString(UUID.randomUUID().toString().toByteArray()) + "-pad-43"
        val digest = MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.US_ASCII))
        return Pkce(verifier, Base64.getUrlEncoder().withoutPadding().encodeToString(digest))
    }

    private fun authorizeUrl(
        challenge: String?,
        method: String? = "S256",
        redirect: String = appRedirect,
    ): String =
        UriComponentsBuilder
            .fromPath("/oauth2/authorize")
            .queryParam("response_type", "code")
            .queryParam("client_id", clientId)
            .queryParam("redirect_uri", redirect)
            .queryParam("scope", "openid")
            .queryParam("state", "st")
            .apply { challenge?.let { queryParam("code_challenge", it) } }
            .apply { method?.let { queryParam("code_challenge_method", it) } }
            .build()
            .encode()
            .toUriString()

    /** A browser session signed in as [email] (the system browser the app opens). */
    private fun signedIn(email: String): MockHttpSession {
        val session = MockHttpSession()
        mvc.post("/login") {
            this.session = session
            with(csrf())
            param("username", email)
            param("password", PASSWORD)
        }
        return session
    }

    private fun authorizeResult(
        session: MockHttpSession,
        url: String,
    ): MvcResult =
        mvc
            .get(url) {
                this.session = session
                accept = MediaType.TEXT_HTML
            }.andReturn()

    private fun code(
        email: String,
        pkce: Pkce,
    ): String {
        val location = authorizeResult(signedIn(email), authorizeUrl(pkce.challenge)).response.redirectedUrl!!
        location shouldStartWith "$appRedirect?"
        return UriComponentsBuilder
            .fromUriString(location)
            .build()
            .queryParams
            .getFirst("code")!!
    }

    private fun redeem(
        code: String,
        verifier: String?,
    ) = mvc.post("/oauth2/token") {
        accept = MediaType.APPLICATION_JSON
        param("grant_type", "authorization_code")
        param("client_id", clientId)
        param("code", code)
        param("redirect_uri", appRedirect)
        verifier?.let { param("code_verifier", it) }
    }

    private fun appTokens(email: String): Pair<String, String> {
        val pkce = pkce()
        val body =
            redeem(code(email, pkce), pkce.verifier)
                .andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsString
        val tokens = json.readTree(body)
        return tokens["access_token"].asText() to tokens["refresh_token"].asText()
    }

    private fun appRefresh(
        refreshToken: String,
        asClient: String = clientId,
    ) = mvc.post("/oauth2/token") {
        param("grant_type", "refresh_token")
        param("client_id", asClient)
        param("refresh_token", refreshToken)
    }

    private fun appRevoke(token: String) =
        mvc.post("/oauth2/revoke") {
            param("client_id", clientId)
            param("token", token)
            param("token_type_hint", "refresh_token")
        }

    private fun ResultActionsDsl.refreshToken(): String {
        andExpect { status { isOk() } }
        return json.readTree(andReturn().response.contentAsString)["refresh_token"].asText()
    }

    private fun ResultActionsDsl.invalidGrant() =
        andExpect {
            status { isBadRequest() }
            jsonPath("$.error") { value("invalid_grant") }
        }

    /** Refused: either a 400 at identity or an error sent back on the (registered) redirect URI, never a code. */
    private fun refusedWithoutCode(result: MvcResult) {
        val location = result.response.redirectedUrl
        if (location == null) {
            result.response.status shouldBe 400
            return
        }
        location shouldNotBe null
        (location.contains("error=") && !location.contains("code=")) shouldBe true
    }

    private fun claims(token: String) = json.readTree(Base64.getUrlDecoder().decode(token.split('.')[1]))

    @Test
    fun `the app signs in with PKCE and no secret, and gets a short access token and a refresh token`() {
        val (id, email) = createUser()
        val pkce = pkce()
        val body =
            redeem(code(email, pkce), pkce.verifier)
                .andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsString
        val tokens = json.readTree(body)
        (tokens["expires_in"].asInt() in 1..600) shouldBe true
        tokens["refresh_token"].asText().isNotBlank() shouldBe true
        val access = claims(tokens["access_token"].asText())
        access["sub"].asText() shouldBe id.toString()
        access["azp"].asText() shouldBe clientId
        sessions.list(id) shouldHaveSize 1
    }

    @Test
    fun `an authorize request without PKCE, or with the plain method, gets no code`() {
        val (_, email) = createUser()
        val session = signedIn(email)
        refusedWithoutCode(authorizeResult(session, authorizeUrl(challenge = null, method = null)))
        val plain = pkce().verifier
        refusedWithoutCode(authorizeResult(session, authorizeUrl(challenge = plain, method = "plain")))
        refusedWithoutCode(authorizeResult(session, authorizeUrl(challenge = plain, method = "S512")))
    }

    @Test
    fun `only the exact registered redirect URI is accepted`() {
        val (_, email) = createUser()
        val session = signedIn(email)
        val challenge = pkce().challenge
        listOf(
            "taxfiller://auth/callback/other",
            "taxfiller://auth/callback?next=x",
            "taxfiller://auth/CALLBACK",
            "taxfillerx://auth/callback",
            "https://attacker.example/auth/callback",
        ).forEach { redirect ->
            val result = authorizeResult(session, authorizeUrl(challenge, redirect = redirect))
            // a wrong redirect URI is never redirected to: identity answers itself
            result.response.redirectedUrl?.startsWith(redirect) shouldNotBe true
            result.response.status shouldBe 400
        }
    }

    @Test
    fun `the code needs the right verifier and works once`() {
        val (_, email) = createUser()
        val pkce = pkce()
        val code = code(email, pkce)
        // no verifier: the public client is not authenticated at all
        redeem(code, null).andExpect { status { isUnauthorized() } }
        val other = pkce()
        val second = code(email, other)
        redeem(second, pkce.verifier).andExpect { status { isBadRequest() } }
        redeem(second, other.verifier).andExpect { status { isOk() } }
        redeem(second, other.verifier).andExpect { status { isBadRequest() } }
    }

    @Test
    fun `the refresh token rotates on every use and a replayed one ends the session`() {
        val (id, email) = createUser()
        val (_, first) = appTokens(email)
        val second = appRefresh(first).refreshToken()
        second shouldNotBe first
        val third = appRefresh(second).refreshToken()

        clock.advance(Duration.ofSeconds(props.refreshReuseGrace.seconds + 1))
        appRefresh(first).invalidGrant()
        sessions.list(id).shouldBeEmpty()
        appRefresh(third).invalidGrant()
    }

    @Test
    fun `another client cannot use the app's refresh token`() {
        val (_, email) = createUser()
        val (_, refresh) = appTokens(email)
        // the BFF's id without its secret is no public client
        appRefresh(refresh, asClient = props.clients.bff.id).andExpect { status { isUnauthorized() } }
        appRefresh(refresh, asClient = "no-such-client").andExpect { status { isUnauthorized() } }
        // the BFF with its secret: the token is not its own
        refresh(refresh).invalidGrant()
        appRefresh(refresh).refreshToken()
    }

    @Test
    fun `sign-out revokes the refresh token and ends the session`() {
        val (id, email) = createUser()
        val (_, refresh) = appTokens(email)
        sessions.list(id) shouldHaveSize 1
        appRevoke(refresh).andExpect { status { isOk() } }
        sessions.list(id).shouldBeEmpty()
        appRefresh(refresh).invalidGrant()
    }

    @Test
    fun `the app cannot revoke or introspect tokens of another client`() {
        val (id, email) = createUser()
        val bffRefresh = bffTokens(email)["refresh_token"].asText()
        appRevoke(bffRefresh).andExpect { status { is4xxClientError() } }
        sessions.list(id) shouldHaveSize 1
        refresh(bffRefresh).andExpect { status { isOk() } }

        val (access, _) = appTokens(email)
        mvc
            .post("/oauth2/introspect") {
                accept = MediaType.APPLICATION_JSON
                param("client_id", clientId)
                param("token", access)
            }.andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `confidential clients still need their secret to refresh`() {
        val (_, email) = createUser()
        val bffRefresh = bffTokens(email)["refresh_token"].asText()
        mvc
            .post("/oauth2/token") {
                with(httpBasic(props.clients.bff.id, "wrong"))
                param("grant_type", "refresh_token")
                param("refresh_token", bffRefresh)
            }.andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `behind an https issuer the public client keeps only its own scheme and https redirects`() {
        val configured = listOf(appRedirect, "http://localhost:8082/auth/callback", "https://app.example/auth/callback")
        ClientsConfig.nativeRedirectUris(configured, httpsIssuer = false) shouldContainExactly configured
        ClientsConfig.nativeRedirectUris(configured, httpsIssuer = true) shouldContainExactly
            listOf(appRedirect, "https://app.example/auth/callback")
        shouldThrow<IllegalArgumentException> { ClientsConfig.nativeRedirectUris(listOf("auth/callback"), httpsIssuer = false) }
    }
}
