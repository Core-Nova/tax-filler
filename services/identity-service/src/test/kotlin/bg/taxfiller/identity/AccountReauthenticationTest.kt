package bg.taxfiller.identity

import bg.taxfiller.identity.service.AccountReauthenticationService
import io.kotest.matchers.nulls.shouldNotBeNull
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldEndWith
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.security.web.context.HttpSessionSecurityContextRepository
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.time.Duration
import java.util.UUID

/** Deleting an account without a password: a fresh sign-in of its linked Google account, from the same session (ADR 0002). */
class AccountReauthenticationTest : GoogleTestBase() {
    @Autowired lateinit var reauthentication: AccountReauthenticationService

    private fun owner(
        id: UUID,
        sid: String? = SID,
    ) = jwt().jwt { builder ->
        builder.subject(id.toString()).claim("roles", listOf("TAX_USER"))
        sid?.let { builder.claim("sid", it) }
    }

    /** An account made through Google: no password, linked to a fresh Google account. */
    private fun googleOnly(linked: Boolean = true): Pair<UUID, FakeGoogleUser> {
        val (id, email) = createUser()
        jdbc.sql("update app_user set password_hash = '!' where id = ?").param(id).update()
        val google = FakeGoogleUser(email = email)
        if (linked) link(id, google.subject)
        return id to google
    }

    private fun start(
        id: UUID,
        sid: String? = SID,
    ): String {
        val body =
            mvc
                .post("/v1/users/me/reauthentication") { with(owner(id, sid)) }
                .andExpect {
                    status { isOk() }
                    header { string("Cache-Control", "no-store") }
                }.andReturn()
                .response.contentAsString
        return json.readTree(body)["url"].asText()
    }

    /** The browser opens the page, posts the ticket and signs in at Google as [google]; where identity sends it back. */
    private fun confirmWithGoogle(
        url: String,
        google: FakeGoogleUser,
        browser: Browser = Browser(),
    ): String {
        val path = url.substringAfter("8081")
        mvc.get(path) { session = browser.session }.andExpect { status { isOk() } }
        mvc
            .post(AccountReauthenticationService.CONFIRM_PATH) {
                session = browser.session
                with(csrf())
                param("ticket", path.substringAfter("ticket="))
            }.andExpect { redirectedUrl("/oauth2/authorization/google?purpose=confirm") }
        val toGoogle = goToGoogle(browser, "?purpose=confirm").redirectedUrl!!
        toGoogle shouldContain "prompt=select_account"
        return comeBack(browser, FakeOidcProvider.approve(toGoogle, google)).redirectedUrl!!
    }

    private fun deleteMe(
        id: UUID,
        sid: String? = SID,
        body: Map<String, String> = emptyMap(),
    ): ResultActionsDsl =
        mvc.delete("/v1/users/me") {
            with(owner(id, sid))
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(body)
        }

    private fun status(id: UUID): String =
        jdbc
            .sql("select status from app_user where id = ?")
            .param(id)
            .query(String::class.java)
            .single()

    @Test
    fun `an account without a password is deleted after its linked Google account signs in again from the same session`() {
        val (id, google) = googleOnly()
        val url = start(id)
        url shouldContain "/login/google/confirm?ticket="
        confirmWithGoogle(url, google) shouldBe "${props.publicBaseUrl}/account/security?deletion=reauthenticated"
        deleteMe(id).andExpect {
            status { isAccepted() }
            jsonPath("$.status") { value("erasure_started") }
        }
        status(id) shouldBe "deleted"
        jdbc
            .sql("select count(*) from account_reauthentication where user_id = ?")
            .param(id)
            .query(Int::class.java)
            .single() shouldBe 0
    }

    @Test
    fun `without a proof, or with any password typed, an account without a password is not deleted`() {
        val (id, _) = googleOnly()
        deleteMe(id).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("reauthentication_required") }
        }
        deleteMe(id, body = mapOf("password" to "!")).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("reauthentication_required") }
        }
        // a started but unfinished re-authentication proves nothing
        start(id)
        deleteMe(id).andExpect { status { isForbidden() } }
        status(id) shouldBe "active"
    }

    @Test
    fun `another Google account proves nothing`() {
        val (id, _) = googleOnly()
        val (_, otherGoogle) = googleOnly()
        confirmWithGoogle(start(id), otherGoogle) shouldBe "${props.publicBaseUrl}/account/security?deletion=google_other_account"
        deleteMe(id).andExpect { status { isForbidden() } }
        // an unlinked Google account too
        confirmWithGoogle(start(id), FakeGoogleUser(email = newEmail())) shouldContain "deletion=google_other_account"
        deleteMe(id).andExpect { status { isForbidden() } }
        status(id) shouldBe "active"
    }

    @Test
    fun `the proof belongs to the session that asked for it, lives five minutes and is taken once`() {
        val (id, google) = googleOnly()
        confirmWithGoogle(start(id, "session-a"), google) shouldContain "reauthenticated"
        deleteMe(id, sid = "session-b").andExpect { status { isForbidden() } }
        deleteMe(id, sid = null).andExpect { status { isForbidden() } }

        val (late, lateGoogle) = googleOnly()
        confirmWithGoogle(start(late), lateGoogle) shouldContain "reauthenticated"
        clock.advance(Duration.ofMinutes(6))
        try {
            deleteMe(late).andExpect {
                status { isForbidden() }
                jsonPath("$.code") { value("reauthentication_required") }
            }
        } finally {
            clock.advance(Duration.ofMinutes(-6))
        }

        val (once, onceGoogle) = googleOnly()
        confirmWithGoogle(start(once), onceGoogle) shouldContain "reauthenticated"
        reauthentication.consume(once, SID) shouldBe true
        reauthentication.consume(once, SID) shouldBe false

        deleteMe(id, sid = "session-a").andExpect { status { isAccepted() } }
    }

    @Test
    fun `a ticket works once and a new start replaces the open one`() {
        val (id, google) = googleOnly()
        val first = start(id).substringAfter("8081")
        val second = start(id).substringAfter("8081")
        mvc.get(first).andExpect { status { isBadRequest() } }
        val browser = Browser()
        mvc
            .post(AccountReauthenticationService.CONFIRM_PATH) {
                session = browser.session
                with(csrf())
                param("ticket", second.substringAfter("ticket="))
            }.andExpect { status { is3xxRedirection() } }
        mvc
            .post(AccountReauthenticationService.CONFIRM_PATH) {
                with(csrf())
                param("ticket", second.substringAfter("ticket="))
            }.andExpect { status { isBadRequest() } }
        mvc.get(second).andExpect { status { isBadRequest() } }
        // the post needs the CSRF token of the page
        val third = start(id).substringAfter("ticket=")
        mvc
            .post(AccountReauthenticationService.CONFIRM_PATH) { param("ticket", third) }
            .andExpect { status { isForbidden() } }
        // the redeemed ticket's round trip proves nothing any more: the newer start replaced it
        val toGoogle = goToGoogle(browser, "?purpose=confirm").redirectedUrl!!
        comeBack(browser, FakeOidcProvider.approve(toGoogle, google)).redirectedUrl shouldContain "deletion=google_failed"
        deleteMe(id).andExpect { status { isForbidden() } }
    }

    @Test
    fun `the round trip signs nobody in and cancelling at Google returns to the account page`() {
        val (id, google) = googleOnly()
        val browser = Browser()
        confirmWithGoogle(start(id), google, browser) shouldContain "reauthenticated"
        val context = browser.session.getAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY)
        (context as? org.springframework.security.core.context.SecurityContext)?.authentication shouldBe null

        val other = Browser()
        val path = start(id).substringAfter("8081")
        mvc.post(AccountReauthenticationService.CONFIRM_PATH) {
            session = other.session
            with(csrf())
            param("ticket", path.substringAfter("ticket="))
        }
        val toGoogle = goToGoogle(other, "?purpose=confirm").redirectedUrl!!
        comeBack(other, FakeOidcProvider.deny(toGoogle)).redirectedUrl shouldBe
            "${props.publicBaseUrl}/account/security?deletion=google_cancelled"
        val after = other.session.getAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY)
        ((after as? org.springframework.security.core.context.SecurityContext)?.authentication is OAuth2AuthenticationToken) shouldBe false
    }

    @Test
    fun `who may start, and the cases that are refused`() {
        val (withPassword, _) = createUser()
        mvc.post("/v1/users/me/reauthentication") { with(owner(withPassword)) }.andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("password_set") }
        }
        val (unlinked, _) = googleOnly(linked = false)
        mvc.post("/v1/users/me/reauthentication") { with(owner(unlinked)) }.andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("not_linked") }
        }
        val (id, _) = googleOnly()
        mvc.post("/v1/users/me/reauthentication") { with(owner(id, sid = null)) }.andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("session_required") }
        }
        mvc
            .post("/v1/users/me/reauthentication") {
                with(
                    jwt().jwt {
                        it
                            .subject(id.toString())
                            .claim("sid", SID)
                            .claim("act", mapOf("sub" to UUID.randomUUID().toString()))
                            .claim("delegation_id", "grant-1")
                    },
                )
            }.andExpect {
                status { isForbidden() }
                jsonPath("$.code") { value("owner_in_person_required") }
            }
        mvc.post("/v1/users/me/reauthentication") { with(csrf()) }.andExpect { status { isUnauthorized() } }
        // a password account still deletes with its password, and leaving it out is a validation error
        deleteMe(withPassword).andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("validation_failed") }
        }
        deleteMe(withPassword, body = mapOf("password" to PASSWORD)).andExpect { status { isAccepted() } }
    }

    @Test
    fun `a Google sign-up deletes itself with its real tokens`() {
        val browser = Browser()
        startClient(browser)
        val google = FakeGoogleUser(email = newEmail())
        signInWithGoogle(browser, google) shouldBe "/login/google/terms"
        val next =
            mvc
                .post("/login/google/terms") {
                    session = browser.session
                    with(csrf())
                    param("accept", "yes")
                }.andReturn()
                .response.redirectedUrl!!
        val access = tokensAfter(browser, next)["access_token"].asText()
        val id = linkedAccount(google.subject).shouldNotBeNull()
        claimsOf(access)["sid"].asText() shouldNotBe ""

        val bearer = "Bearer $access"
        val body =
            mvc
                .post("/v1/users/me/reauthentication") { header("Authorization", bearer) }
                .andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsString
        val url = json.readTree(body)["url"].asText()
        url shouldNotContain google.subject
        mvc
            .delete("/v1/users/me") {
                header("Authorization", bearer)
                contentType = MediaType.APPLICATION_JSON
                content = "{}"
            }.andExpect { status { isForbidden() } }
        // single sign-on: identity's session of that browser lives on; the confirmation runs in it and puts it back unchanged
        browser.session.isInvalid shouldBe false
        confirmWithGoogle(url, google, browser) shouldContain "reauthenticated"
        mvc
            .delete("/v1/users/me") {
                header("Authorization", bearer)
                contentType = MediaType.APPLICATION_JSON
                content = "{}"
            }.andExpect { status { isAccepted() } }
        status(id) shouldBe "deleted"
        // the deletion ends every identity browser session of the account: this one hands out no new code
        startClient(browser)!! shouldEndWith "/login"
        browser.session.isInvalid shouldBe true
    }

    private companion object {
        const val SID = "session-1"
    }

    @Test
    fun `G17 a confirmation with Google also counts as a recent sign-in of the session that asked`() {
        val (id, google) = googleOnly()
        val sid = sessionOf(id, null)
        mvc.post("/v1/users/me/mfa/enrol") { with(owner(id, sid)) }.andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("reauthentication_required") }
        }
        confirmWithGoogle(start(id, sid), google) shouldBe "${props.publicBaseUrl}/account/security?deletion=reauthenticated"
        mvc.post("/v1/users/me/mfa/enrol") { with(owner(id, sid)) }.andExpect { status { isOk() } }
    }
}
