package bg.taxfiller.identity

import bg.taxfiller.identity.model.NO_PASSWORD
import bg.taxfiller.security.Role
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.nulls.shouldBeNull
import io.kotest.matchers.nulls.shouldNotBeNull
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.time.Duration
import java.util.UUID

/** GS04 to GS06, GS13: sign in and sign up with Google against the fake provider. */
class GoogleSignInTest : GoogleTestBase() {
    @Autowired lateinit var notices: CapturingSecurityNotifier

    @AfterEach
    fun providerUp() {
        FakeOidcProvider.tokenEndpointDown = false
    }

    private fun outbox(
        subject: String,
        userId: UUID,
    ): List<String> =
        jdbc
            .sql("select payload::text from outbox_event where subject = ? and payload->>'userId' = ?")
            .params(subject, userId.toString())
            .query(String::class.java)
            .list()

    @Test
    fun `the request to Google carries PKCE, state and nonce, the fixed callback and only openid email`() {
        val browser = Browser()
        startClient(browser)
        val location = goToGoogle(browser).redirectedUrl!!
        location shouldStartWith "${FakeOidcProvider.issuer}/authorize?"
        location shouldContain "code_challenge_method=S256"
        location shouldContain "code_challenge="
        location shouldContain "state="
        location shouldContain "nonce="
        location shouldContain "scope=openid%20email"
        location shouldContain "redirect_uri=http://localhost:8081/login/oauth2/code/google"
        location shouldNotContain "client_secret"
    }

    @Test
    fun `an unknown Google account with a new address gets an account after the terms, verified, with the consent`() {
        val browser = Browser()
        startClient(browser)
        val google = FakeGoogleUser(email = newEmail())
        signInWithGoogle(browser, google) shouldBe "/login/google/terms"
        linkedAccount(google.subject).shouldBeNull()

        mvc.get("/login/google/terms") { session = browser.session }.andExpect {
            status { isOk() }
            content { string(org.hamcrest.Matchers.containsString("name=\"accept\"")) }
        }
        mvc
            .post("/login/google/terms") {
                session = browser.session
                with(csrf())
            }.andExpect { status { isBadRequest() } }
        val next =
            mvc
                .post("/login/google/terms") {
                    session = browser.session
                    with(csrf())
                    param("accept", "yes")
                }.andReturn()
                .response.redirectedUrl!!
        next shouldContain "/oauth2/authorize"

        val id = linkedAccount(google.subject).shouldNotBeNull()
        val row =
            jdbc
                .sql("select email, email_verified, password_hash from app_user where id = ?")
                .param(id)
                .query()
                .singleRow()
        row["email"] shouldBe google.email
        row["email_verified"] shouldBe true
        row["password_hash"] shouldBe NO_PASSWORD
        jdbc
            .sql("select purpose || ':' || decision || ':' || channel from consent_record where user_id = ? order by purpose")
            .param(id)
            .query(String::class.java)
            .list() shouldContainExactly
            listOf("privacy:given:web", "terms:given:web")
        val registered = outbox("user.registered", id)
        json.readTree(registered.single())["method"].asText() shouldBe "google"
        registered.single() shouldNotContain "@"

        val tokens = tokensAfter(browser, next)
        val claims = claimsOf(tokens["access_token"].asText())
        claims["sub"].asText() shouldBe id.toString()
        claims["amr"].map { it.asText() } shouldContainExactly listOf("fed")
        // a sign-up interim state works once
        mvc.get("/login/google/terms") { session = browser.session }.andExpect { redirectedUrl("/login?error=google_failed") }
    }

    @Test
    fun `cancelling on the terms page or at Google makes nothing and says it was cancelled`() {
        val browser = Browser()
        val google = FakeGoogleUser(email = newEmail())
        signInWithGoogle(browser, google) shouldBe "/login/google/terms"
        mvc
            .post("/login/google/terms/cancel") {
                session = browser.session
                with(csrf())
            }.andExpect { redirectedUrl("/login?error=google_cancelled") }
        linkedAccount(google.subject).shouldBeNull()
        jdbc
            .sql("select count(*) from app_user where email = ?")
            .param(google.email)
            .query(Int::class.java)
            .single() shouldBe 0

        val other = Browser()
        val denied = FakeOidcProvider.deny(goToGoogle(other).redirectedUrl!!)
        comeBack(other, denied).redirectedUrl shouldBe "/login?error=google_cancelled"
    }

    @Test
    fun `a known Google account signs in to its account, and the token says it came through Google`() {
        val (id, email) = createUser()
        val google = FakeGoogleUser(email = "changed-${UUID.randomUUID()}@example.test")
        link(id, google.subject)
        val browser = Browser()
        startClient(browser)
        val next = signInWithGoogle(browser, google)
        next shouldContain "/oauth2/authorize"
        claimsOf(tokensAfter(browser, next)["access_token"].asText())["sub"].asText() shouldBe id.toString()
        // the address at Google changed: ours does not follow it
        jdbc
            .sql("select email from app_user where id = ?")
            .param(id)
            .query(String::class.java)
            .single() shouldBe email
    }

    @Test
    fun `a matching address is not merged, the link waits for the password of that account in the same session`() {
        val (id, email) = createUser()
        val google = FakeGoogleUser(email = email)
        val browser = Browser()
        startClient(browser)
        signInWithGoogle(browser, google) shouldBe "/login?google=link"
        linkedAccount(google.subject).shouldBeNull()
        // not signed in: the authorize request still goes to the sign-in page
        mvc.get("/login") { session = browser.session }.andExpect {
            content { string(org.hamcrest.Matchers.containsString("class=\"notice\"")) }
            content { string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("btn-google"))) }
        }

        val next =
            mvc
                .post("/login") {
                    session = browser.session
                    with(csrf())
                    param("username", email)
                    param("password", PASSWORD)
                }.andReturn()
                .response.redirectedUrl!!
        next shouldContain "/oauth2/authorize"
        linkedAccount(google.subject) shouldBe id
        notices.of(id, "sign_in_method_linked").size shouldBe 1

        // from now on Google signs in to it directly
        val again = Browser()
        startClient(again)
        signInWithGoogle(again, google) shouldContain "/oauth2/authorize"
    }

    @Test
    fun `the sign-in page of a waiting link holds the linked account's address from the session, never from the query`() {
        val (_, email) = createUser()
        val (_, otherEmail) = createUser()
        val google = FakeGoogleUser(email = email)
        val browser = Browser()
        startClient(browser)
        signInWithGoogle(browser, google) shouldBe "/login?google=link"
        val page =
            mvc
                .get("/login?google=link&username=$otherEmail&email=$otherEmail") { session = browser.session }
                .andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsString
        // the account's own address as stored, editable, and the focus on the password
        page shouldContain "name=\"username\" type=\"email\""
        page shouldContain "value=\"$email\""
        page shouldNotContain otherEmail
        page shouldNotContain "readonly"
        Regex("<input id=\"password\"[^>]*autofocus").containsMatchIn(page) shouldBe true
        Regex("<input id=\"username\"[^>]*autofocus").containsMatchIn(page) shouldBe false

        // another browser, or the same page without a waiting link, shows an empty field
        mvc.get("/login?google=link") { session = Browser().session }.andExpect {
            content { string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString(email))) }
        }
        // once the waiting link has run out the address is gone too
        clock.advance(Duration.ofMinutes(11))
        try {
            mvc.get("/login?google=link") { session = browser.session }.andExpect {
                content { string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString(email))) }
            }
        } finally {
            clock.advance(Duration.ofMinutes(-11))
        }
    }

    @Test
    fun `a takeover attempt is refused, proving another account, or no proof at all, links nothing`() {
        val (victim, victimEmail) = createUser()
        val (_, attackerEmail) = createUser()
        val google = FakeGoogleUser(email = victimEmail)
        val browser = Browser()
        startClient(browser)
        signInWithGoogle(browser, google) shouldBe "/login?google=link"
        mvc.post("/login") {
            session = browser.session
            with(csrf())
            param("username", attackerEmail)
            param("password", PASSWORD)
        }
        linkedAccount(google.subject).shouldBeNull()
        notices.of(victim, "sign_in_method_linked").size shouldBe 0

        // without the password nothing happens either, and the waiting state runs out
        val idle = Browser()
        startClient(idle)
        signInWithGoogle(idle, google) shouldBe "/login?google=link"
        clock.advance(Duration.ofMinutes(11))
        try {
            mvc.post("/login") {
                session = idle.session
                with(csrf())
                param("username", victimEmail)
                param("password", PASSWORD)
            }
            linkedAccount(google.subject).shouldBeNull()
        } finally {
            clock.advance(Duration.ofMinutes(-11))
        }
    }

    @Test
    fun `an address Google has not verified is refused and makes nothing`() {
        val google = FakeGoogleUser(email = newEmail(), emailVerified = false)
        signInWithGoogle(Browser(), google) shouldBe "/login?error=google_unverified"
        linkedAccount(google.subject).shouldBeNull()
        jdbc
            .sql("select count(*) from app_user where email = ?")
            .param(google.email)
            .query(Int::class.java)
            .single() shouldBe 0
    }

    @Test
    fun `the second factor is still asked after Google`() {
        val (id, _) = createUser()
        jdbc
            .sql("insert into user_totp (user_id, secret_cipher, confirmed, created_at, confirmed_at) values (?, 'x', true, now(), now())")
            .param(id)
            .update()
        val google = FakeGoogleUser(email = newEmail())
        link(id, google.subject)
        val browser = Browser()
        startClient(browser)
        signInWithGoogle(browser, google) shouldBe "/login/otp"
        // the session reaches nothing else, the authorize endpoint included
        mvc
            .get("/oauth2/authorize?client_id=x") {
                session = browser.session
                accept = MediaType.TEXT_HTML
            }.andExpect { redirectedUrl("/login/otp") }
    }

    @Test
    fun `staff accounts and the admin client never sign in with Google`() {
        val (staff, staffEmail) = createUser(Role.SUPPORT)
        val linkedSub = FakeGoogleUser(email = newEmail())
        link(staff, linkedSub.subject)
        signInWithGoogle(Browser(), linkedSub) shouldBe "/login?error=google_not_allowed"
        signInWithGoogle(Browser(), FakeGoogleUser(email = staffEmail)) shouldBe "/login?error=google_not_allowed"

        val admin = Browser()
        startClient(
            admin,
            props.clients.admin.id,
            props.clients.admin.redirectUris
                .first(),
        )
        goToGoogle(admin).redirectedUrl shouldBe "/login?error=google_not_allowed"
        mvc.get("/login") { session = admin.session }.andExpect {
            content { string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("btn-google"))) }
        }
    }

    @Test
    fun `a callback with a state this browser did not start is refused before the token endpoint`() {
        val browser = Browser()
        val location = goToGoogle(browser).redirectedUrl!!
        val callback = FakeOidcProvider.approve(location, FakeGoogleUser(email = newEmail()))
        val before = FakeOidcProvider.tokenRequests
        comeBack(browser, callback.replace(Regex("state=[^&]+"), "state=forged")).redirectedUrl shouldBe "/login?error=google_failed"
        // another browser cannot use it at all (login CSRF)
        comeBack(Browser(), callback).redirectedUrl shouldBe "/login?error=google_failed"
        FakeOidcProvider.tokenRequests shouldBe before
    }

    @Test
    fun `ID tokens with a wrong nonce, audience or issuer, a bad signature or past their expiry are refused`() {
        val bent =
            listOf(
                FakeGoogleUser(email = newEmail(), nonceOverride = "not-the-nonce"),
                FakeGoogleUser(email = newEmail(), audienceOverride = "someone-else"),
                FakeGoogleUser(email = newEmail(), issuerOverride = "https://evil.example"),
                FakeGoogleUser(email = newEmail(), signWithOtherKey = true),
                FakeGoogleUser(email = newEmail(), lifetime = Duration.ofMinutes(-10)),
            )
        bent.forEach { user ->
            signInWithGoogle(Browser(), user) shouldBe "/login?error=google_failed"
            linkedAccount(user.subject).shouldBeNull()
        }
    }

    @Test
    fun `a provider that does not answer is reported as unavailable`() {
        FakeOidcProvider.tokenEndpointDown = true
        signInWithGoogle(Browser(), FakeGoogleUser(email = newEmail())) shouldBe "/login?error=google_unavailable"
    }

    @Test
    fun `a locked account stays locked through Google`() {
        val (id, _) = createUser()
        val google = FakeGoogleUser(email = newEmail())
        link(id, google.subject)
        jdbc.sql("update app_user set status = 'locked' where id = ?").param(id).update()
        signInWithGoogle(Browser(), google) shouldBe "/login?error=locked"
        json.readTree(outbox("user.login_failed", id).single())["method"].asText() shouldBe "google"
    }

    @Test
    fun `the sign-in page shows the Google button with the G mark and the Bulgarian text`() {
        mvc.get("/login?lang=bg").andExpect {
            content { string(org.hamcrest.Matchers.containsString("href=\"/oauth2/authorization/google\"")) }
            content { string(org.hamcrest.Matchers.containsString("Вход с Google")) }
            content { string(org.hamcrest.Matchers.containsString("<svg class=\"g-mark\"")) }
        }
        mvc.get("/login?lang=en&error=google_unavailable").andExpect {
            content { string(org.hamcrest.Matchers.containsString("Sign in with Google")) }
            content { string(org.hamcrest.Matchers.containsString("Google is not answering")) }
        }
    }
}
