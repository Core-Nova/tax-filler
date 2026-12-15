package bg.taxfiller.identity

import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.web.util.UriComponentsBuilder
import java.security.MessageDigest
import java.util.Base64
import java.util.UUID

/** One browser in a Google test: its session, and the PKCE verifier of our own client's authorization request. */
class Browser(
    val session: MockHttpSession = MockHttpSession(),
    val verifier: String =
        Base64.getUrlEncoder().withoutPadding().encodeToString(UUID.randomUUID().toString().toByteArray()) +
            "-pad-to-43-chars",
)

/** Identity with Google switched on against [FakeOidcProvider] (flag on, client id and secret set). */
abstract class GoogleTestBase : IdentityTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun google(registry: DynamicPropertyRegistry) {
            registry.add("taxfiller.identity.google.issuer") { FakeOidcProvider.issuer }
            registry.add("taxfiller.identity.google.client-id") { FakeOidcProvider.CLIENT_ID }
            registry.add("taxfiller.identity.google.client-secret") { FakeOidcProvider.CLIENT_SECRET }
            registry.add("taxfiller.identity.flags.enabled") { "identity.google_sign_in" }
        }

        const val CALLBACK = "/login/oauth2/code/google"
    }

    /**
     * The BFF's authorize request (saved by identity while the browser signs in), as in [bffTokens]; where identity sends the
     * browser (the sign-in page, or the client with a code when the identity session is signed in).
     */
    protected fun startClient(
        browser: Browser,
        clientId: String = props.clients.bff.id,
        redirectUri: String =
            props.clients.bff.redirectUris
                .first(),
    ): String? {
        val challenge =
            Base64.getUrlEncoder().withoutPadding().encodeToString(
                MessageDigest.getInstance("SHA-256").digest(browser.verifier.toByteArray()),
            )
        val url =
            UriComponentsBuilder
                .fromPath("/oauth2/authorize")
                .queryParam("response_type", "code")
                .queryParam("client_id", clientId)
                .queryParam("redirect_uri", redirectUri)
                .queryParam("scope", "openid")
                .queryParam("state", "s")
                .queryParam("code_challenge", challenge)
                .queryParam("code_challenge_method", "S256")
                .build()
                .toUriString()
        return mvc
            .get(url) {
                session = browser.session
                accept = MediaType.TEXT_HTML
            }.andReturn()
            .response.redirectedUrl
    }

    /** Clicks "Sign in with Google": the address identity sends the browser to at the provider. */
    protected fun goToGoogle(
        browser: Browser,
        query: String = "",
    ): MockHttpServletResponse =
        mvc
            .get("/oauth2/authorization/google$query") { session = browser.session }
            .andReturn()
            .response

    /** Comes back from the provider on [callback] (path and query); the answer of identity's callback. */
    protected fun comeBack(
        browser: Browser,
        callback: String,
    ): MockHttpServletResponse =
        // a URI, not a template: the state is already encoded and must reach identity as the provider sent it
        mvc
            .get(java.net.URI.create(callback)) {
                session = browser.session
                with { it.apply { serverPort = 8081 } }
            }.andReturn()
            .response

    /** The whole Google round trip for [user]; returns where identity sends the browser afterwards. */
    protected fun signInWithGoogle(
        browser: Browser,
        user: FakeGoogleUser,
    ): String {
        val toGoogle = goToGoogle(browser).redirectedUrl!!
        return comeBack(browser, FakeOidcProvider.approve(toGoogle, user)).redirectedUrl!!
    }

    /** Follows the saved authorize request to the BFF callback and redeems the code; the token response. */
    protected fun tokensAfter(
        browser: Browser,
        savedRequest: String,
    ): JsonNode {
        val redirect =
            mvc
                .get(savedRequest) {
                    session = browser.session
                    accept = MediaType.TEXT_HTML
                }.andReturn()
                .response.redirectedUrl!!
        val code =
            UriComponentsBuilder
                .fromUriString(redirect)
                .build()
                .queryParams
                .getFirst("code") ?: error("no code in $redirect")
        val body =
            mvc
                .post("/oauth2/token") {
                    with(httpBasic(props.clients.bff.id, props.clients.bff.secret!!))
                    param("grant_type", "authorization_code")
                    param("code", code)
                    param(
                        "redirect_uri",
                        props.clients.bff.redirectUris
                            .first(),
                    )
                    param("code_verifier", browser.verifier)
                }.andReturn()
                .response.contentAsString
        return json.readTree(body)
    }

    /** The claims of a JWT, without checking it (the tests read what identity issued). */
    protected fun claimsOf(jwt: String): JsonNode = json.readTree(Base64.getUrlDecoder().decode(jwt.split('.')[1]))

    protected fun linkedAccount(subject: String): UUID? =
        jdbc
            .sql("select user_id from external_identity where provider = 'google' and subject = ?")
            .param(subject)
            .query(UUID::class.java)
            .optional()
            .orElse(null)

    protected fun link(
        userId: UUID,
        subject: String,
    ) {
        jdbc
            .sql("insert into external_identity (user_id, provider, subject, linked_at) values (?, 'google', ?, now())")
            .params(userId, subject)
            .update()
    }
}
