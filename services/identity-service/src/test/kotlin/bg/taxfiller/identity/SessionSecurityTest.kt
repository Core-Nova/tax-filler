package bg.taxfiller.identity

import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post

/**
 * P09, identity's browser session: a new session id at every sign-in (password and Google), and the session ends once the
 * client has its code, so nothing at identity signs the next person in silently or survives "sign out everywhere".
 */
class SessionSecurityTest : GoogleTestBase() {
    private val bffCallback get() =
        props.clients.bff.redirectUris
            .first()

    private fun passwordSignIn(
        browser: Browser,
        email: String,
    ): String =
        mvc
            .post("/login") {
                session = browser.session
                with(csrf())
                param("username", email)
                param("password", PASSWORD)
            }.andReturn()
            .response.redirectedUrl!!

    private fun follow(
        browser: Browser,
        url: String,
    ): String =
        mvc
            .get(url) {
                session = browser.session
                accept = MediaType.TEXT_HTML
            }.andReturn()
            .response.redirectedUrl!!

    @Test
    fun `a password sign-in gets a new session id, and a planted id is worth nothing afterwards`() {
        val (_, email) = createUser()
        val browser = Browser()
        startClient(browser)
        val planted = browser.session.id
        val next = passwordSignIn(browser, email)
        browser.session.id shouldNotBe planted
        follow(browser, next) shouldStartWith bffCallback
    }

    @Test
    fun `a Google sign-in gets a new session id`() {
        val (userId, _) = createUser()
        val user = FakeGoogleUser(subject = "fixation-${userId.toString().take(8)}", email = newEmail())
        link(userId, user.subject)
        val browser = Browser()
        startClient(browser)
        val planted = browser.session.id
        val next = signInWithGoogle(browser, user)
        browser.session.id shouldNotBe planted
        follow(browser, next) shouldStartWith bffCallback
    }

    @Test
    fun `the identity session ends once the client has its code`() {
        val (_, email) = createUser()
        val browser = Browser()
        startClient(browser)
        val code = follow(browser, passwordSignIn(browser, email))
        code shouldContain "code="
        code shouldContain "state=s"
        browser.session.isInvalid shouldBe true
        // nothing of the sign-in is left in the security context of the request either
        SecurityContextHolder.getContext().authentication shouldBe null
    }
}
