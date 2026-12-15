package bg.taxfiller.identity

import bg.taxfiller.identity.repository.AdminUserRepository
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldEndWith
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.time.Duration

/**
 * P09, identity's browser session: a new session id at every sign-in (password and Google), and single sign-on (owner's
 * decision 2026-12-15) that ends with the sign-in: "Sign out" (identity's session ended by its sid), sign out everywhere and
 * a lock leave no identity session that signs anyone in silently.
 */
class SessionSecurityTest : GoogleTestBase() {
    @Autowired lateinit var adminUsers: AdminUserRepository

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
    fun `single sign-on works within the identity session`() {
        val (_, email) = createUser()
        val browser = Browser()
        startClient(browser)
        follow(browser, passwordSignIn(browser, email)) shouldStartWith bffCallback
        browser.session.isInvalid shouldBe false
        // the next sign-in of the client (a new BFF session, a link from the account page) needs no password
        val again = startClient(browser)!!
        again shouldStartWith bffCallback
        again shouldContain "code="
    }

    @Test
    fun `after Sign out the identity session of that sign-in is refused and the sign-in page asks again`() {
        val (_, email) = createUser()
        val browser = Browser()
        startClient(browser)
        val tokens = tokensAfter(browser, passwordSignIn(browser, email))
        val sid = claimsOf(tokens["access_token"].asText())["sid"].asText()
        // what the BFF does at "Sign out": it ends identity's session of that sign-in by its sid
        mvc
            .delete("/v1/users/me/sessions/$sid") { header("Authorization", bearer(tokens)) }
            .andExpect { status { isNoContent() } }

        startClient(browser)!! shouldEndWith "/login"
        browser.session.isInvalid shouldBe true
        SecurityContextHolder.getContext().authentication shouldBe null
        val fresh = Browser()
        startClient(fresh)
        mvc
            .get("/login") { session = fresh.session }
            .andExpect { status { isOk() } }
            .andReturn()
            .response.contentAsString shouldContain "name=\"password\""
        // the password signs in again as usual
        follow(fresh, passwordSignIn(fresh, email)) shouldStartWith bffCallback
    }

    @Test
    fun `sign out everywhere ends every identity session of the person, with or without a code`() {
        val (_, email) = createUser()
        val withTokens = Browser()
        startClient(withTokens)
        val tokens = tokensAfter(withTokens, passwordSignIn(withTokens, email))
        val withCode = Browser()
        startClient(withCode)
        follow(withCode, passwordSignIn(withCode, email)) shouldStartWith bffCallback
        // signed in at identity, the code not fetched yet
        val halfway = Browser()
        startClient(halfway)
        val saved = passwordSignIn(halfway, email)
        clock.advance(Duration.ofSeconds(1))

        mvc
            .post("/v1/users/me/sessions/sign-out-everywhere") { header("Authorization", bearer(tokens)) }
            .andExpect { status { isNoContent() } }

        startClient(withTokens)!! shouldEndWith "/login"
        startClient(withCode)!! shouldEndWith "/login"
        follow(halfway, saved) shouldEndWith "/login"
        // a sign-in made afterwards is not affected
        val next = Browser()
        startClient(next)
        follow(next, passwordSignIn(next, email)) shouldStartWith bffCallback
        startClient(next)!! shouldStartWith bffCallback
    }

    @Test
    fun `a locked account's identity session gets no new code`() {
        val (userId, email) = createUser()
        val browser = Browser()
        startClient(browser)
        follow(browser, passwordSignIn(browser, email)) shouldStartWith bffCallback
        adminUsers.lock(userId)
        startClient(browser)!! shouldEndWith "/login"
        browser.session.isInvalid shouldBe true
    }

    private fun bearer(tokens: JsonNode) = "Bearer ${tokens["access_token"].asText()}"
}
