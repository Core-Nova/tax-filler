package bg.taxfiller.identity

import bg.taxfiller.identity.model.Base32
import bg.taxfiller.identity.model.Totp
import bg.taxfiller.security.Role
import com.nimbusds.jose.jwk.JWKSet
import com.nimbusds.jose.jwk.source.ImmutableJWKSet
import com.nimbusds.jose.proc.SecurityContext
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic
import org.springframework.test.web.servlet.MvcResult
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.web.util.UriComponentsBuilder
import java.security.MessageDigest
import java.time.Duration
import java.util.Base64
import java.util.UUID

/** The browser sign-in with its second step, the admin client and the machine client, end to end. */
class StaffSignInTest : IdentityTestBase() {
    private val adminRedirect get() =
        props.clients.admin.redirectUris
            .first()
    private val bffRedirect = "http://localhost:8080/api/v1/auth/callback"

    private class Pkce(
        val verifier: String =
            Base64.getUrlEncoder().withoutPadding().encodeToString(UUID.randomUUID().toString().toByteArray()) +
                "-padding-to-43",
    ) {
        val challenge: String =
            Base64.getUrlEncoder().withoutPadding().encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray()))
    }

    private fun authorizeUrl(
        clientId: String,
        redirect: String,
        pkce: Pkce,
    ) = UriComponentsBuilder
        .fromPath("/oauth2/authorize")
        .queryParam("response_type", "code")
        .queryParam("client_id", clientId)
        .queryParam("redirect_uri", redirect)
        .queryParam("scope", "openid")
        .queryParam("state", "state-1")
        .queryParam("code_challenge", pkce.challenge)
        .queryParam("code_challenge_method", "S256")
        .build()
        .toUriString()

    private fun browse(
        session: MockHttpSession,
        url: String,
    ): MvcResult =
        mvc
            .get(url) {
                this.session = session
                accept = MediaType.TEXT_HTML
            }.andReturn()

    private fun passwordLogin(
        session: MockHttpSession,
        email: String,
        password: String = PASSWORD,
    ): String? =
        mvc
            .post("/login") {
                this.session = session
                with(csrf())
                param("username", email)
                param("password", password)
            }.andReturn()
            .response.redirectedUrl

    private fun post(
        session: MockHttpSession,
        path: String,
        vararg params: Pair<String, String>,
    ): MvcResult =
        mvc
            .post(path) {
                this.session = session
                with(csrf())
                params.forEach { (k, v) -> param(k, v) }
            }.andReturn()

    private fun codeFor(secret: String) = Totp.code(Base32.decode(secret), Totp.stepAt(clock.instant()))

    private fun secretOf(page: String) = Regex("""<code id="secret">([A-Z2-7]+)</code>""").find(page)!!.groupValues[1]

    /** Signs in as a staff account that has not enrolled, through the admin client, and enrols. Returns the secret and the saved-request URL. */
    private fun enrolDuringSignIn(
        session: MockHttpSession,
        email: String,
        url: String,
    ): Pair<String, List<String>> {
        browse(session, url).response.redirectedUrl!! shouldContain "/login"
        passwordLogin(session, email) shouldBe "/login/otp/enrol"
        val page = browse(session, "/login/otp/enrol").response.contentAsString
        val secret = secretOf(page)
        val recovery = post(session, "/login/otp/enrol", "code" to codeFor(secret)).response.contentAsString
        recovery shouldContain "recovery-codes"
        val codes = Regex("""<li><code>([a-z0-9-]+)</code></li>""").findAll(recovery).map { it.groupValues[1] }.toList()
        codes.size shouldBe 10
        return secret to codes
    }

    private fun exchange(
        code: String,
        pkce: Pkce,
        redirect: String,
        clientId: String,
        secret: String,
    ) = mvc.post("/oauth2/token") {
        with(httpBasic(clientId, secret))
        param("grant_type", "authorization_code")
        param("code", code)
        param("redirect_uri", redirect)
        param("code_verifier", pkce.verifier)
    }

    private fun codeFrom(result: MvcResult): String? =
        result.response.redirectedUrl
            ?.let {
                UriComponentsBuilder
                    .fromUriString(it)
                    .build()
                    .queryParams
                    .getFirst("code")
            }

    private fun claimsOf(accessToken: String) = json.readTree(Base64.getUrlDecoder().decode(accessToken.split('.')[1]))

    @Test
    fun `an admin without a second factor cannot finish sign-in to the admin client`() {
        val (_, email) = createUser(Role.ADMIN)
        val pkce = Pkce()
        val url = authorizeUrl(props.clients.admin.id, adminRedirect, pkce)
        val session = MockHttpSession()
        browse(session, url)
        // straight after the password the account is taken to enrolment
        passwordLogin(session, email) shouldBe "/login/otp/enrol"
        // and nothing else works: the authorize endpoint sends it back instead of issuing a code
        repeat(2) {
            val redirected = browse(session, url).response.redirectedUrl
            redirected shouldBe "/login/otp/enrol"
        }
        // a wrong code does not help
        post(session, "/login/otp/enrol", "code" to "000000").response.status shouldBe 401
        browse(session, url).response.redirectedUrl shouldBe "/login/otp/enrol"
        // nor does skipping to the verify page or the "done" step
        browse(session, "/login/otp").response.redirectedUrl shouldBe "/login/otp/enrol"
        post(session, "/login/otp/done").response.redirectedUrl shouldBe "/login"
        browse(session, url).response.redirectedUrl shouldBe "/login/otp/enrol"
    }

    @Test
    fun `the same applies to support and analyst accounts, through any client`() {
        listOf(Role.SUPPORT, Role.ANALYST).forEach { role ->
            val (_, email) = createUser(role)
            val pkce = Pkce()
            val session = MockHttpSession()
            val url = authorizeUrl(props.clients.bff.id, bffRedirect, pkce)
            browse(session, url)
            passwordLogin(session, email) shouldBe "/login/otp/enrol"
            browse(session, url).response.redirectedUrl shouldBe "/login/otp/enrol"
        }
    }

    @Test
    fun `an admin enrols at first sign-in and then gets an admin client token that says it used a second factor`() {
        val (id, email) = createUser(Role.ADMIN)
        val pkce = Pkce()
        val url = authorizeUrl(props.clients.admin.id, adminRedirect, pkce)
        val session = MockHttpSession()
        enrolDuringSignIn(session, email, url)
        // the recovery codes were shown but "continue" was not pressed: still held back
        browse(session, url).response.redirectedUrl shouldBe "/login/otp"

        val done = post(session, "/login/otp/done")
        done.response.redirectedUrl!! shouldContain "/oauth2/authorize"
        val code = codeFrom(browse(session, done.response.redirectedUrl!!))
        code shouldNotBe null

        val tokens =
            json.readTree(
                exchange(code!!, pkce, adminRedirect, props.clients.admin.id, props.clients.admin.secret!!)
                    .andReturn()
                    .response.contentAsString,
            )
        val claims = claimsOf(tokens["access_token"].asText())
        claims["sub"].asText() shouldBe id.toString()
        claims["aud"].toString() shouldContain props.audience
        claims["azp"].asText() shouldBe "taxfiller-admin"
        claims["amr"].map { it.asText() } shouldBe listOf("pwd", "otp", "mfa")
        claims["roles"].map { it.asText() } shouldBe listOf("ADMIN", "TAX_USER")

        // the real token reaches the admin API, and a state-changing call needs no CSRF token with a bearer header
        val access = tokens["access_token"].asText()
        val (target, _) = createUser()
        mvc.post("/v1/admin/users/$target/lock") { header("Authorization", "Bearer $access") }.andExpect { status { isNoContent() } }
        mvc.get("/v1/admin/users/$target/sessions") { header("Authorization", "Bearer $access") }.andExpect { status { isOk() } }
        // the admin's own session is listed (the token exchange created an authorization)
        mvc.get("/v1/admin/users/$id/sessions") { header("Authorization", "Bearer $access") }.andExpect {
            status { isOk() }
            jsonPath("$.sessions.length()") { value(1) }
            jsonPath("$.sessions[0].createdAt") { exists() }
            jsonPath("$.sessions[0].lastSeenAt") { exists() }
        }
        mvc
            .post(
                "/v1/admin/users/$id/sign-out-everywhere",
            ) { header("Authorization", "Bearer $access") }
            .andExpect { status { isNoContent() } }
        mvc.get("/v1/admin/users/$id/sessions") { header("Authorization", "Bearer $access") }.andExpect {
            jsonPath("$.sessions.length()") { value(0) }
        }
        // the refresh token no longer works
        mvc
            .post("/oauth2/token") {
                with(httpBasic(props.clients.admin.id, props.clients.admin.secret!!))
                param("grant_type", "refresh_token")
                param("refresh_token", tokens["refresh_token"].asText())
            }.andExpect { status { isBadRequest() } }
    }

    @Test
    fun `staff get no single sign-on into the admin client, while a user client keeps it in the same browser`() {
        val (_, email) = createUser(Role.ADMIN)
        val adminUrl = authorizeUrl(props.clients.admin.id, adminRedirect, Pkce())
        val (secret, _) = enrolDuringSignIn(MockHttpSession(), email, adminUrl)
        clock.advance(Duration.ofSeconds(Totp.STEP_SECONDS))

        // a user client: password and code once, then single sign-on within the identity session
        val browser = MockHttpSession()
        browse(browser, authorizeUrl(props.clients.bff.id, bffRedirect, Pkce()))
        passwordLogin(browser, email) shouldBe "/login/otp"
        val accepted = post(browser, "/login/otp", "code" to codeFor(secret))
        codeFrom(browse(browser, accepted.response.redirectedUrl!!)) shouldNotBe null
        codeFrom(browse(browser, authorizeUrl(props.clients.bff.id, bffRedirect, Pkce()))) shouldNotBe null
        browser.isInvalid shouldBe false

        // the admin client in that browser does not ride on it: the session ends and the sign-in page asks again
        val refused = browse(browser, adminUrl)
        codeFrom(refused) shouldBe null
        refused.response.redirectedUrl!! shouldContain "/login"
        browser.isInvalid shouldBe true

        // a sign-in made for the admin client gets its code, and identity's session ends right after it
        clock.advance(Duration.ofSeconds(Totp.STEP_SECONDS))
        val staff = MockHttpSession()
        browse(staff, adminUrl)
        passwordLogin(staff, email) shouldBe "/login/otp"
        val second = post(staff, "/login/otp", "code" to codeFor(secret))
        codeFrom(browse(staff, second.response.redirectedUrl!!)) shouldNotBe null
        staff.isInvalid shouldBe true

        // the next admin sign-in asks for the password and the second factor again
        val next = MockHttpSession()
        val again = browse(next, adminUrl)
        codeFrom(again) shouldBe null
        again.response.redirectedUrl!! shouldContain "/login"
        passwordLogin(next, email) shouldBe "/login/otp"
    }

    @Test
    fun `an enrolled admin signs in with a code, a used code is refused and a recovery code works once`() {
        val (_, email) = createUser(Role.ADMIN)
        val pkce = Pkce()
        val url = authorizeUrl(props.clients.admin.id, adminRedirect, pkce)
        val (secret, recovery) = enrolDuringSignIn(MockHttpSession(), email, url)
        clock.advance(Duration.ofSeconds(Totp.STEP_SECONDS))

        // second sign-in: password, then code
        val session = MockHttpSession()
        browse(session, url)
        passwordLogin(session, email) shouldBe "/login/otp"
        browse(session, url).response.redirectedUrl shouldBe "/login/otp"
        post(session, "/login/otp", "code" to "123456").response.status shouldBe 401
        val good = codeFor(secret)
        val accepted = post(session, "/login/otp", "code" to good)
        codeFrom(browse(session, accepted.response.redirectedUrl!!)) shouldNotBe null

        // the same code on a third sign-in is a replay
        val replay = MockHttpSession()
        browse(replay, url)
        passwordLogin(replay, email) shouldBe "/login/otp"
        post(replay, "/login/otp", "code" to good).response.status shouldBe 401
        // a recovery code gets in, once
        post(replay, "/login/otp", "code" to recovery[0]).response.redirectedUrl!! shouldContain "/oauth2/authorize"
        val again = MockHttpSession()
        browse(again, url)
        passwordLogin(again, email) shouldBe "/login/otp"
        post(again, "/login/otp", "code" to recovery[0]).response.status shouldBe 401
    }

    @Test
    fun `five wrong codes in the sign-in form lock it`() {
        val (_, email) = createUser(Role.ADMIN)
        val url = authorizeUrl(props.clients.admin.id, adminRedirect, Pkce())
        val (secret, _) = enrolDuringSignIn(MockHttpSession(), email, url)
        clock.advance(Duration.ofSeconds(Totp.STEP_SECONDS))
        val session = MockHttpSession()
        browse(session, url)
        passwordLogin(session, email)
        repeat(5) { post(session, "/login/otp", "code" to "00000$it").response.status shouldBe 401 }
        post(session, "/login/otp", "code" to codeFor(secret)).response.status shouldBe 429
    }

    @Test
    fun `a user without a staff role is turned away from the admin client`() {
        val (_, email) = createUser()
        val pkce = Pkce()
        val url = authorizeUrl(props.clients.admin.id, adminRedirect, pkce)
        val session = MockHttpSession()
        browse(session, url)
        // an ordinary user has no second step; the saved request leads back to authorize
        val next = passwordLogin(session, email)!!
        val denied = browse(session, next).response.redirectedUrl!!
        denied shouldStartWith adminRedirect
        denied shouldContain "error=access_denied"
        denied shouldContain "state=state-1"
        denied shouldNotContain "code="
    }

    @Test
    fun `an ordinary user still signs in to the BFF client without a second step`() {
        val (_, email) = createUser()
        val pkce = Pkce()
        val url = authorizeUrl(props.clients.bff.id, bffRedirect, pkce)
        val session = MockHttpSession()
        browse(session, url)
        val next = passwordLogin(session, email)!!
        next shouldContain "/oauth2/authorize"
        val code = codeFrom(browse(session, next))
        code shouldNotBe null
        val tokens =
            json.readTree(
                exchange(code!!, pkce, bffRedirect, props.clients.bff.id, props.clients.bff.secret!!).andReturn().response.contentAsString,
            )
        val claims = claimsOf(tokens["access_token"].asText())
        claims["azp"].asText() shouldBe "taxfiller-bff"
        claims["amr"].map { it.asText() } shouldBe listOf("pwd")
        // the last sign-in is recorded
        jdbc
            .sql("select last_sign_in_at is not null from app_user where email = ?")
            .param(email)
            .query(Boolean::class.java)
            .single() shouldBe true
    }

    @Test
    fun `an enrolled staff account is held at the code page after the password and gets no code`() {
        val (_, email) = createUser(Role.SUPPORT)
        val url = authorizeUrl(props.clients.admin.id, adminRedirect, Pkce())
        enrolDuringSignIn(MockHttpSession(), email, url)
        val session = MockHttpSession()
        browse(session, url)
        passwordLogin(session, email) shouldBe "/login/otp"
        codeFrom(browse(session, url)) shouldBe null
    }

    private fun machineToken(vararg scopes: String) =
        mvc.post("/oauth2/token") {
            with(httpBasic(props.clients.bffService.id, props.clients.bffService.secret!!))
            param("grant_type", "client_credentials")
            if (scopes.isNotEmpty()) param("scope", scopes.joinToString(" "))
        }

    @Test
    fun `the machine client gets flags_read and nothing else`() {
        val service = props.clients.bffService
        // asking for it explicitly, and asking for nothing, both give flags:read
        listOf(machineToken("flags:read"), machineToken()).forEach { request ->
            val body =
                json.readTree(
                    request
                        .andExpect { status { isOk() } }
                        .andReturn()
                        .response.contentAsString,
                )
            val verifier =
                bg.taxfiller.security.TokenVerifier(
                    ImmutableJWKSet<SecurityContext>(
                        JWKSet.parse(
                            mvc
                                .get("/oauth2/jwks")
                                .andReturn()
                                .response.contentAsString,
                        ),
                    ),
                    props.issuer,
                    props.audience,
                    // P06: the token names admin-service, the one service flags:read is for
                    "admin-service",
                )
            val principal = verifier.verify(body["access_token"].asText())
            principal.scopes shouldBe setOf("flags:read")
            principal.audience shouldBe setOf("admin-service")
            principal.roles shouldBe emptySet()
            principal.subject shouldBe "taxfiller-bff-service"
            claimsOf(body["access_token"].asText())["azp"].asText() shouldBe "taxfiller-bff-service"
            body.has("refresh_token") shouldBe false
        }
        // any other scope is refused, alone or next to flags:read
        machineToken("case:read").andExpect { status { isBadRequest() } }
        machineToken("flags:read", "documents:read").andExpect { status { isBadRequest() } }
        machineToken("openid").andExpect { status { isBadRequest() } }
        // a wrong secret is refused
        mvc
            .post("/oauth2/token") {
                with(httpBasic(service.id, "wrong-secret"))
                param("grant_type", "client_credentials")
            }.andExpect { status { isUnauthorized() } }
        // and the client cannot use the code flow or hold a user session
        mvc
            .post("/oauth2/token") {
                with(httpBasic(service.id, service.secret!!))
                param("grant_type", "authorization_code")
                param("code", "x")
                param("redirect_uri", "http://localhost/x")
            }.andExpect { status { is4xxClientError() } }
    }
}
