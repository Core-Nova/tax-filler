package bg.taxfiller.identity

import io.kotest.matchers.nulls.shouldBeNull
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.util.UUID

/** GS07: the owner's sign-in methods, linking Google from the account page and the unlinking rules. */
class GoogleLinkingTest : GoogleTestBase() {
    @Autowired lateinit var notices: CapturingSecurityNotifier

    /** The owner's token in a session they signed in to just now (G17: link and unlink need a recent sign-in). */
    private fun owner(id: UUID) =
        jwt().jwt {
            it
                .subject(id.toString())
                .claim("roles", listOf("TAX_USER"))
                .claim("sid", sessionOf(id))
        }

    private fun delegate(id: UUID) =
        jwt().jwt {
            it
                .subject(id.toString())
                .claim("act", mapOf("sub" to UUID.randomUUID().toString()))
                .claim("delegation_id", "grant-1")
        }

    private fun startLink(id: UUID): String {
        val body =
            mvc
                .post("/v1/users/me/sign-in-methods/google") { with(owner(id)) }
                .andExpect {
                    status { isOk() }
                    header { string("Cache-Control", "no-store") }
                }.andReturn()
                .response.contentAsString
        return json.readTree(body)["url"].asText()
    }

    @Test
    fun `the list names the methods and never a subject id`() {
        val (id, _) = createUser()
        val google = FakeGoogleUser(email = newEmail())
        link(id, google.subject)
        val body =
            mvc
                .get("/v1/users/me/sign-in-methods") { with(owner(id)) }
                .andExpect {
                    status { isOk() }
                    jsonPath("$.methods[0].method") { value("password") }
                    jsonPath("$.methods[1].method") { value("google") }
                    jsonPath("$.methods[1].linkedAt") { exists() }
                    jsonPath("$.googleAvailable") { value(true) }
                }.andReturn()
                .response.contentAsString
        body shouldNotContain google.subject
    }

    @Test
    fun `a delegated token gets none of it`() {
        val (id, _) = createUser()
        mvc.get("/v1/users/me/sign-in-methods") { with(delegate(id)) }.andExpect { status { isForbidden() } }
        mvc.post("/v1/users/me/sign-in-methods/google") { with(delegate(id)) }.andExpect { status { isForbidden() } }
        mvc.delete("/v1/users/me/sign-in-methods/google") { with(delegate(id)) }.andExpect { status { isForbidden() } }
    }

    @Test
    fun `the owner links Google from the account page in their own signed-in browser, once`() {
        val (id, _) = createUser()
        val url = startLink(id)
        url shouldContain "/login/google/link?ticket="
        val path = url.substringAfter("8081")
        val browser = Browser()
        mvc
            .get(path) {
                session = browser.session
                with(user(id.toString()))
            }.andExpect { status { isOk() } }
        val ticket = path.substringAfter("ticket=")
        mvc
            .post("/login/google/link") {
                session = browser.session
                with(user(id.toString()))
                with(csrf())
                param("ticket", ticket)
            }.andExpect { redirectedUrl("/oauth2/authorization/google?purpose=link") }
        val toGoogle =
            mvc
                .get("/oauth2/authorization/google?purpose=link") { session = browser.session }
                .andReturn()
                .response.redirectedUrl!!
        val google = FakeGoogleUser(email = "other-${UUID.randomUUID()}@example.test")
        comeBack(browser, FakeOidcProvider.approve(toGoogle, google)).redirectedUrl shouldBe
            "${props.publicBaseUrl}/account/security?google=linked"
        linkedAccount(google.subject) shouldBe id
        notices.of(id, "sign_in_method_linked").size shouldBe 1

        // the ticket is used up
        mvc
            .post("/login/google/link") {
                session = browser.session
                with(user(id.toString()))
                with(csrf())
                param("ticket", ticket)
            }.andExpect { status { isBadRequest() } }
        mvc.post("/v1/users/me/sign-in-methods/google") { with(owner(id)) }.andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("already_linked") }
        }
    }

    @Test
    fun `a ticket opened in another person's session links nothing (linking CSRF)`() {
        val (attacker, _) = createUser()
        val (victim, _) = createUser()
        val ticket = startLink(attacker).substringAfter("ticket=")
        mvc.get("/login/google/link?ticket=$ticket") { with(user(victim.toString())) }.andExpect { status { isBadRequest() } }
        mvc
            .post("/login/google/link") {
                with(user(victim.toString()))
                with(csrf())
                param("ticket", ticket)
            }.andExpect { status { isBadRequest() } }
        // without any identity session the page asks for a sign-in first
        mvc
            .get("/login/google/link?ticket=$ticket") { accept = org.springframework.http.MediaType.TEXT_HTML }
            .andExpect { redirectedUrl("http://localhost/login") }
    }

    @Test
    fun `a Google account linked elsewhere is refused on the account page`() {
        val (holder, _) = createUser()
        val (id, _) = createUser()
        val google = FakeGoogleUser(email = newEmail())
        link(holder, google.subject)
        val ticket = startLink(id).substringAfter("ticket=")
        val browser = Browser()
        mvc.post("/login/google/link") {
            session = browser.session
            with(user(id.toString()))
            with(csrf())
            param("ticket", ticket)
        }
        val toGoogle =
            mvc
                .get(
                    "/oauth2/authorization/google?purpose=link",
                ) { session = browser.session }
                .andReturn()
                .response.redirectedUrl!!
        comeBack(browser, FakeOidcProvider.approve(toGoogle, google)).redirectedUrl shouldBe
            "${props.publicBaseUrl}/account/security?google=google_in_use"
        linkedAccount(google.subject) shouldBe holder
    }

    @Test
    fun `unlinking needs a password, so a Google-only account is refused, a password account unlinks and is told`() {
        val browser = Browser()
        startClient(browser)
        val google = FakeGoogleUser(email = newEmail())
        signInWithGoogle(browser, google)
        mvc.post("/login/google/terms") {
            session = browser.session
            with(csrf())
            param("accept", "yes")
        }
        val googleOnly = linkedAccount(google.subject)!!
        mvc.delete("/v1/users/me/sign-in-methods/google") { with(owner(googleOnly)) }.andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("last_sign_in_method") }
        }
        mvc.get("/v1/users/me/sign-in-methods") { with(owner(googleOnly)) }.andExpect {
            jsonPath("$.methods.length()") { value(1) }
            jsonPath("$.methods[0].method") { value("google") }
        }

        val (id, _) = createUser()
        val other = FakeGoogleUser(email = newEmail())
        link(id, other.subject)
        mvc.delete("/v1/users/me/sign-in-methods/google") { with(owner(id)) }.andExpect { status { isNoContent() } }
        linkedAccount(other.subject).shouldBeNull()
        notices.of(id, "sign_in_method_unlinked").size shouldBe 1
        mvc.delete("/v1/users/me/sign-in-methods/google") { with(owner(id)) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("not_linked") }
        }
    }

    @Test
    fun `the admin API shows the sign-in methods and no subject id`() {
        val (id, email) = createUser()
        val google = FakeGoogleUser(email = newEmail())
        link(id, google.subject)
        val staff =
            jwt().jwt {
                it
                    .subject(UUID.randomUUID().toString())
                    .claim("roles", listOf("SUPPORT"))
                    .claim("amr", listOf("pwd", "otp", "mfa"))
                    .claim("azp", props.clients.admin.id)
            }
        val body =
            mvc
                .get("/v1/admin/users?email=$email") { with(staff) }
                .andExpect {
                    status { isOk() }
                    jsonPath("$.users[0].signInMethods[0]") { value("password") }
                    jsonPath("$.users[0].signInMethods[1]") { value("google") }
                }.andReturn()
                .response.contentAsString
        body shouldNotContain google.subject
    }
}
