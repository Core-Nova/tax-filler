package bg.taxfiller.identity

import bg.taxfiller.identity.controller.PageLang
import bg.taxfiller.identity.controller.PageLanguages
import bg.taxfiller.identity.event.LoginAttemptListener
import bg.taxfiller.identity.model.Base32
import bg.taxfiller.identity.model.NO_PASSWORD
import bg.taxfiller.identity.model.Totp
import bg.taxfiller.identity.service.SecondFactorService
import bg.taxfiller.identity.service.TotpEnrolmentService
import bg.taxfiller.security.Role
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.hamcrest.Matchers.containsString
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.web.util.UriComponentsBuilder

/** D20: the identity-owned sign-in, sign-out and second-step pages and their shared stylesheet. */
class LoginPagesTest : IdentityTestBase() {
    @Autowired lateinit var enrolment: TotpEnrolmentService

    @Autowired lateinit var secondFactor: SecondFactorService

    @Autowired lateinit var encoder: PasswordEncoder

    private fun page(
        path: String,
        acceptLanguage: String? = null,
        session: MockHttpSession = MockHttpSession(),
    ): String =
        mvc
            .get(path) {
                this.session = session
                acceptLanguage?.let { header("Accept-Language", it) }
            }.andExpect { status { isOk() } }
            .andReturn()
            .response
            .contentAsString

    private fun signIn(
        email: String,
        password: String = PASSWORD,
    ) = mvc
        .post("/login") {
            with(csrf())
            param("username", email)
            param("password", password)
        }.andReturn()
        .response.redirectedUrl

    /** A session that signed in with a password and is held at the code step: enrol first when [enrolled] is false. */
    private fun heldAtCodeStep(enrolled: Boolean): MockHttpSession {
        val (id, email) = createUser(Role.SUPPORT)
        if (enrolled) {
            val secret = enrolment.begin(id).secret
            secondFactor.activate(id, Totp.code(Base32.decode(secret), Totp.stepAt(clock.instant())))
        }
        val session = MockHttpSession()
        mvc
            .post("/login") {
                this.session = session
                with(csrf())
                param("username", email)
                param("password", PASSWORD)
            }.andExpect { redirectedUrl(if (enrolled) "/login/otp" else "/login/otp/enrol") }
        return session
    }

    @Test
    fun `the login page is Bulgarian by default and carries every part of the form`() {
        val html = page("/login")
        html shouldContain "<html lang=\"bg\">"
        html shouldContain "Здравей отново"
        html shouldContain "Danak"
        html shouldContain "<label for=\"username\">Имейл</label>"
        html shouldContain "<label for=\"password\">Парола</label>"
        html shouldContain "name=\"username\" type=\"email\" autocomplete=\"username\""
        html shouldContain "name=\"password\" type=\"password\" autocomplete=\"current-password\""
        html shouldContain "<form method=\"post\" action=\"/login\">"
        html shouldContain "<button class=\"btn\" type=\"submit\">Влез</button>"
        html shouldContain "name=\"_csrf\" value=\""
        html shouldContain "Забравена парола?"
        html shouldContain "href=\"${props.publicBaseUrl}/forgot-password\""
        html shouldContain "href=\"${props.publicBaseUrl}/sign-up\""
        html shouldContain "<link rel=\"stylesheet\" href=\"/assets/identity.css\">"
    }

    @Test
    fun `no page carries inline style or script, so the closed CSP is enough`() {
        val ownHost = Regex.escape(props.publicBaseUrl.substringAfter("//"))
        listOf(
            page("/login"),
            page("/login?error=locked"),
            page("/logout"),
            page("/login/otp", session = heldAtCodeStep(enrolled = true)),
        ).forEach { html ->
            html shouldNotContain "<script"
            html shouldNotContain "<style"
            html shouldNotContain " style="
            Regex("\\son[a-z]+=").containsMatchIn(html) shouldBe false
            // the only absolute links point at the web app
            Regex("(src|href)=\"https?://(?!$ownHost)").containsMatchIn(html) shouldBe false
        }
    }

    @Test
    fun `English comes from Accept-Language or from lang, the choice wins and is remembered`() {
        page("/login", acceptLanguage = "en-US,en;q=0.9") shouldContain "<html lang=\"en\">"
        page("/login", acceptLanguage = "en-US,en;q=0.9") shouldContain "Forgot your password?"
        page("/login", acceptLanguage = "de-DE,de;q=0.9") shouldContain "<html lang=\"bg\">"
        page("/login", acceptLanguage = "bg") shouldNotContain "Forgot"
        val session = MockHttpSession()
        page("/login?lang=en", acceptLanguage = "bg", session = session) shouldContain "<html lang=\"en\">"
        page("/login", acceptLanguage = "bg", session = session) shouldContain "Create an account"
        page("/login?lang=bg", session = session) shouldContain "Забравена парола?"
    }

    /** Starts a BFF authorization in [session] (as the app does), so `/login` follows a saved authorization request. */
    private fun authorize(
        session: MockHttpSession,
        uiLocales: String?,
    ) {
        val url =
            UriComponentsBuilder
                .fromPath("/oauth2/authorize")
                .queryParam("response_type", "code")
                .queryParam("client_id", props.clients.bff.id)
                .queryParam(
                    "redirect_uri",
                    props.clients.bff.redirectUris
                        .first(),
                ).queryParam("scope", "openid")
                .queryParam("state", "s")
                .queryParam("code_challenge", "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
                .queryParam("code_challenge_method", "S256")
                .apply { uiLocales?.let { queryParam("ui_locales", it) } }
                .build()
                .toUriString()
        mvc
            .get(url) {
                this.session = session
                accept = MediaType.TEXT_HTML
            }.andExpect { status { is3xxRedirection() } }
    }

    @Test
    fun `ui_locales of the authorization request beats Accept-Language, and the page switch beats both`() {
        val session = MockHttpSession()
        authorize(session, "bg")
        page("/login", acceptLanguage = "en-US,en;q=0.9", session = session) shouldContain "<html lang=\"bg\">"
        // the page switch is an explicit choice: it wins over the app's language and stays
        page("/login?lang=en", session = session) shouldContain "<html lang=\"en\">"
        authorize(session, "bg")
        page("/login", acceptLanguage = "bg", session = session) shouldContain "<html lang=\"en\">"

        val english = MockHttpSession()
        authorize(english, "en-GB bg")
        page("/login", acceptLanguage = "bg", session = english) shouldContain "Forgot your password?"
        page("/logout", acceptLanguage = "bg", session = english) shouldContain "<html lang=\"en\">"

        // no or an unsupported ui_locales falls back to Accept-Language, then to Bulgarian
        val none = MockHttpSession()
        authorize(none, "de")
        page("/login", acceptLanguage = "en", session = none) shouldContain "<html lang=\"en\">"
        authorize(none, null)
        page("/login", session = none) shouldContain "<html lang=\"bg\">"
    }

    @Test
    fun `a ui_locales value names the first supported language`() {
        PageLanguages.firstSupported("bg") shouldBe PageLang.BG
        PageLanguages.firstSupported("en-US bg") shouldBe PageLang.EN
        PageLanguages.firstSupported("de  BG-bg") shouldBe PageLang.BG
        PageLanguages.firstSupported("de fr") shouldBe null
        PageLanguages.firstSupported("") shouldBe null
    }

    @Test
    fun `a wrong password and an unknown address look the same`() {
        val (_, email) = createUser()
        signIn(email, "not the password") shouldBe "/login?error"
        signIn(newEmail(), "not the password") shouldBe "/login?error"
        val html = page("/login?error")
        html shouldContain "role=\"alert\""
        html shouldContain CREDENTIALS_BG
        html shouldContain "aria-invalid=\"true\""
        page("/login?error", acceptLanguage = "en") shouldContain "The email or the password is not right, or the account is paused"
        // a hand-made value shows the same message and nothing else
        page("/login?error=whatever") shouldContain CREDENTIALS_BG
    }

    @Test
    fun `a locked account is answered exactly like an unknown address, even with the right password`() {
        val (_, locked) = createUser()
        repeat(LoginAttemptListener.MAX_FAILURES) { signIn(locked, "wrong $it") shouldBe "/login?error" }
        val unknown = newEmail()
        listOf(signIn(locked), signIn(locked, "wrong again"), signIn(unknown), signIn(unknown, "wrong again"))
            .forEach { it shouldBe "/login?error" }
        // the lock is real: it is set, and the right password above did not clear it
        jdbc
            .sql("select locked_until is not null and locked_until > ? from app_user where email = ?")
            .params(java.sql.Timestamp.from(clock.instant()), locked)
            .query(Boolean::class.java)
            .single() shouldBe true
        val html = page("/login?error")
        html shouldContain "15 минути"
        html shouldContain CREDENTIALS_BG
        // the old lock link, still used by a Google sign-in of a locked account, shows the very same sentence
        page("/login?error=locked") shouldContain CREDENTIALS_BG
    }

    @Test
    fun `every kind of address costs one password check, so timing does not tell them apart`() {
        val (_, plain) = createUser()
        val (_, locked) = createUser()
        repeat(LoginAttemptListener.MAX_FAILURES) { signIn(locked, "wrong $it") }
        val (googleOnlyId, googleOnly) = createUser()
        jdbc.sql("update app_user set password_hash = ? where id = ?").params(NO_PASSWORD, googleOnlyId).update()
        val unverified = registeredOnly()
        val checks = (encoder as CountingPasswordEncoder).checks
        listOf(plain, locked, googleOnly, unverified, newEmail()).forEach { address ->
            val before = checks.get()
            signIn(address, "not the password") shouldBe "/login?error"
            checks.get() - before shouldBe 1
        }
        // the locked account with its right password too: checked, then refused like the rest
        val before = checks.get()
        signIn(locked) shouldBe "/login?error"
        checks.get() - before shouldBe 1
    }

    @Test
    fun `an unverified address is only named to someone who typed its password`() {
        val unverified = registeredOnly()
        signIn(unverified, "not the password") shouldBe "/login?error"
        signIn(unverified) shouldBe "/login?error=unverified"
        page("/login?error=unverified") shouldContain "още не е потвърден"
        page("/login?error=unverified", acceptLanguage = "en") shouldContain "not confirmed yet"
    }

    /** An account registered but never verified. */
    private fun registeredOnly(): String {
        val email = newEmail()
        mvc.post("/v1/users") {
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("email" to email, "password" to PASSWORD))
        }
        return email
    }

    @Test
    fun `the sign-out confirmation and the signed-out notice use the same frame`() {
        val html = page("/logout")
        html shouldContain "<form method=\"post\" action=\"/logout\">"
        html shouldContain "name=\"_csrf\""
        html shouldContain "/assets/identity.css"
        mvc
            .post("/logout") { with(csrf()) }
            .andExpect { redirectedUrl("/login?logout") }
        val after = page("/login?logout")
        after shouldContain "role=\"status\""
        after shouldContain "Излезе от профила си."
    }

    @Test
    fun `the stylesheet and the font are public, cacheable and self-contained`() {
        mvc
            .get("/assets/identity.css")
            .andExpect {
                status { isOk() }
                content { contentTypeCompatibleWith("text/css") }
                header { string("Cache-Control", containsString("max-age=3600")) }
                header { string("Cache-Control", containsString("public")) }
                header { exists("Last-Modified") }
            }
        val css = page("/assets/identity.css")
        css shouldContain "prefers-color-scheme: dark"
        css shouldContain "#2b59c3"
        css shouldContain "#7096ff"
        css shouldNotContain "@import"
        css shouldNotContain "http"
        mvc.get("/assets/fonts/SourceSerif4_700Bold.ttf").andExpect { status { isOk() } }
        mvc.get("/assets/nope.css").andExpect { status { isNotFound() } }
    }

    @Test
    fun `the code pages use the frame, the stylesheet and the chosen language`() {
        val (_, email) = createUser(Role.SUPPORT)
        val session = MockHttpSession()
        mvc
            .post("/login") {
                this.session = session
                with(csrf())
                param("username", email)
                param("password", PASSWORD)
            }.andExpect { redirectedUrl("/login/otp/enrol") }
        val enrol = page("/login/otp/enrol", session = session)
        enrol shouldContain "/assets/identity.css"
        enrol shouldContain "Настрой втората стъпка"
        enrol shouldContain "<code id=\"secret\">"
        enrol shouldContain "<label for=\"code\">Код</label>"
        // the stylesheet is reachable while the second step is still owed
        mvc.get("/assets/identity.css") { this.session = session }.andExpect { status { isOk() } }
        val wrong =
            mvc
                .post("/login/otp/enrol") {
                    this.session = session
                    with(csrf())
                    param("code", "000000")
                    header("Accept-Language", "en")
                }.andExpect { status { isUnauthorized() } }
                .andReturn()
                .response.contentAsString
        wrong shouldContain "That code is not valid."
        wrong shouldContain "role=\"alert\""
        wrong shouldContain "<html lang=\"en\">"
    }

    @Test
    fun `the verify page is styled and bilingual`() {
        val session = heldAtCodeStep(enrolled = true)
        val bg = page("/login/otp", session = session)
        bg shouldContain "Втора стъпка за вход"
        bg shouldContain "/assets/identity.css"
        bg shouldContain "autocomplete=\"one-time-code\""
        page("/login/otp?lang=en", session = session) shouldContain "Two-step verification"
    }
}

private const val CREDENTIALS_BG =
    "Имейлът или паролата не са верни, или акаунтът е заключен за малко след много опити. Опитай пак след 15 минути или смени паролата."
