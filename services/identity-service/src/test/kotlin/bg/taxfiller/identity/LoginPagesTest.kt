package bg.taxfiller.identity

import bg.taxfiller.identity.model.Base32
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
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post

/** D20: the identity-owned sign-in, sign-out and second-step pages and their shared stylesheet. */
class LoginPagesTest : IdentityTestBase() {
    @Autowired lateinit var enrolment: TotpEnrolmentService

    @Autowired lateinit var secondFactor: SecondFactorService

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

    @Test
    fun `a wrong password and an unknown address look the same`() {
        val (_, email) = createUser()
        signIn(email, "not the password") shouldBe "/login?error"
        signIn(newEmail(), "not the password") shouldBe "/login?error"
        val html = page("/login?error")
        html shouldContain "role=\"alert\""
        html shouldContain "Имейлът или паролата не са верни."
        html shouldContain "aria-invalid=\"true\""
        html shouldNotContain "заключен"
        page("/login?error", acceptLanguage = "en") shouldContain "The email or the password is not right."
        // a hand-made value shows the plain message and nothing else
        page("/login?error=whatever") shouldContain "Имейлът или паролата не са верни."
    }

    @Test
    fun `a locked account and an unverified one get their own pages that still fit an unknown address`() {
        val (_, locked) = createUser()
        repeat(LoginAttemptListener.MAX_FAILURES) { signIn(locked, "wrong $it") shouldBe "/login?error" }
        signIn(locked) shouldBe "/login?error=locked"
        val lockedHtml = page("/login?error=locked")
        lockedHtml shouldContain "role=\"alert\""
        lockedHtml shouldContain "15 минути"
        lockedHtml shouldContain "Имейлът или паролата не са верни"

        val unverified = newEmail()
        mvc.post("/v1/users") {
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("email" to unverified, "password" to PASSWORD))
        }
        signIn(unverified) shouldBe "/login?error=unverified"
        page("/login?error=unverified") shouldContain "още не е потвърден"
        page("/login?error=unverified", acceptLanguage = "en") shouldContain "not confirmed yet"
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
        css shouldContain "#4338ca"
        css shouldContain "#a5b4fc"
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
