package bg.taxfiller.identity

import bg.taxfiller.identity.model.NO_PASSWORD
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.time.Duration
import java.util.Base64
import java.util.UUID

/** G17a: changing the password and the e-mail while signed in; both need a recent sign-in and end every other session. */
class AccountChangeTest : IdentityTestBase() {
    @Autowired lateinit var notices: CapturingSecurityNotifier

    @Autowired lateinit var confirmations: CapturingEmailChangeNotifier

    private val chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
    private val iphone =
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
    private val newPassword = "a much longer passphrase 42"

    private fun bearer(tokens: JsonNode) = "Bearer ${tokens["access_token"].asText()}"

    private fun sidOf(tokens: JsonNode): String {
        val payload = tokens["access_token"].asText().split('.')[1]
        return json.readTree(Base64.getUrlDecoder().decode(payload))["sid"].asText()
    }

    private fun post(
        auth: String,
        path: String,
        body: Map<String, String>,
    ): ResultActionsDsl =
        mvc.post(path) {
            header("Authorization", auth)
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(body)
        }

    private fun changePassword(
        auth: String,
        password: String = newPassword,
    ) = post(auth, "/v1/users/me/password", mapOf("newPassword" to password))

    private fun requestEmail(
        auth: String,
        email: String,
    ) = post(auth, "/v1/users/me/email-change", mapOf("email" to email))

    private fun confirmEmail(
        auth: String,
        token: String,
    ) = post(auth, "/v1/users/me/email-change/confirm", mapOf("token" to token))

    private fun signInWorks(
        email: String,
        password: String,
    ): Boolean {
        val session = MockHttpSession()
        val target =
            mvc
                .post("/login") {
                    this.session = session
                    with(csrf())
                    param("username", email)
                    param("password", password)
                }.andReturn()
                .response.redirectedUrl
        return target != null && !target.contains("error")
    }

    @Test
    fun `a recent sign-in changes the password, ends the other sessions and keeps this one`() {
        val (id, email) = createUser()
        val desktop = bffTokens(email, chrome)
        val phone = bffTokens(email, iphone)
        val ended =
            json.readTree(
                changePassword(bearer(desktop))
                    .andExpect {
                        status { isOk() }
                        header { string("Cache-Control", "no-store") }
                    }.andReturn()
                    .response.contentAsString,
            )["ended"]
        ended.map { it.asText() } shouldBe listOf(sidOf(phone))
        refresh(phone["refresh_token"].asText()).andExpect { status { isBadRequest() } }
        refresh(desktop["refresh_token"].asText()).andExpect { status { isOk() } }
        signInWorks(email, PASSWORD) shouldBe false
        signInWorks(email, newPassword) shouldBe true
        notices.of(id, "password_changed") shouldHaveSize 1
    }

    @Test
    fun `without a recent sign-in the password waits for the password typed again`() {
        val (_, email) = createUser()
        val tokens = bffTokens(email, chrome)
        clock.advance(Duration.ofMinutes(6))
        changePassword(bearer(tokens)).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("reauthentication_required") }
        }
        post(bearer(tokens), "/v1/users/me/reauthentication/password", mapOf("password" to PASSWORD)).andExpect { status { isOk() } }
        changePassword(bearer(tokens)).andExpect { status { isOk() } }
    }

    @Test
    fun `a weak password is refused and an account without a password gets 409`() {
        val (id, email) = createUser()
        val tokens = bffTokens(email, chrome)
        changePassword(bearer(tokens), "short").andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("weak_password") }
        }
        changePassword(bearer(tokens), email).andExpect { status { isBadRequest() } }
        jdbc.sql("update app_user set password_hash = ? where id = ?").params(NO_PASSWORD, id).update()
        changePassword(bearer(tokens)).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("no_password") }
        }
    }

    @Test
    fun `an e-mail change sends a link to the new address and switches it on confirmation`() {
        val (id, email) = createUser()
        val desktop = bffTokens(email, chrome)
        val phone = bffTokens(email, iphone)
        val target = newEmail()
        requestEmail(bearer(desktop), target.uppercase()).andExpect {
            status { isAccepted() }
            jsonPath("$.status") { value("verification_sent") }
            jsonPath("$.expiresAt") { exists() }
        }
        val sent = confirmations.sentTo(target).single()
        sent.userId shouldBe id
        sent.link shouldStartWith "${props.publicBaseUrl.trimEnd('/')}/account?emailChange="
        notices.of(id, "email_changed").shouldBeEmpty()

        confirmEmail(bearer(desktop), confirmations.tokenFor(target)).andExpect {
            status { isOk() }
            jsonPath("$.ended[0]") { value(sidOf(phone)) }
        }
        mvc.get("/v1/users/me") { header("Authorization", bearer(desktop)) }.andExpect {
            jsonPath("$.email") { value(target) }
            jsonPath("$.emailVerified") { value(true) }
        }
        refresh(phone["refresh_token"].asText()).andExpect { status { isBadRequest() } }
        notices.of(id, "email_changed").single().email shouldBe email
        signInWorks(target, PASSWORD) shouldBe true
        // the link works once
        confirmEmail(bearer(desktop), confirmations.tokenFor(target)).andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("invalid_token") }
        }
    }

    @Test
    fun `an address of another account gets the same answer and no link`() {
        val (_, email) = createUser()
        val (_, taken) = createUser()
        val tokens = bffTokens(email, chrome)
        requestEmail(bearer(tokens), taken).andExpect {
            status { isAccepted() }
            jsonPath("$.status") { value("verification_sent") }
        }
        confirmations.sentTo(taken).shouldBeEmpty()
        requestEmail(bearer(tokens), email).andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("same_email") }
        }
    }

    @Test
    fun `a request needs a recent sign-in, a link expires after a day and a newer request replaces it`() {
        val (_, email) = createUser()
        val tokens = bffTokens(email, chrome)
        val first = newEmail()
        val second = newEmail()
        requestEmail(bearer(tokens), first).andExpect { status { isAccepted() } }
        requestEmail(bearer(tokens), second).andExpect { status { isAccepted() } }
        confirmEmail(bearer(tokens), confirmations.tokenFor(first)).andExpect { status { isBadRequest() } }

        val expiresAt =
            jdbc
                .sql("select expires_at from email_change where user_id = ? and ended_at is null")
                .param(userId(email))
                .query(java.sql.Timestamp::class.java)
                .single()
                .toInstant()
        val drift = Duration.between(clock.instant().plus(Duration.ofHours(24)), expiresAt).abs()
        (drift < Duration.ofSeconds(1)) shouldBe true
        // the link runs out after a day: its expiry is moved instead of the shared clock, which lock tests read against the database
        jdbc
            .sql("update email_change set expires_at = ? where user_id = ? and ended_at is null")
            .params(java.sql.Timestamp.from(clock.instant().minusSeconds(1)), userId(email))
            .update()
        confirmEmail(bearer(tokens), confirmations.tokenFor(second)).andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("invalid_token") }
        }
        clock.advance(Duration.ofMinutes(6))
        confirmEmail(bearer(tokens), confirmations.tokenFor(second)).andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("invalid_token") }
        }
        requestEmail(bearer(tokens), newEmail()).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("reauthentication_required") }
        }
    }

    @Test
    fun `a link confirms only for its own account, and the requests of one account are limited`() {
        val (_, email) = createUser()
        val (_, otherEmail) = createUser()
        val mine = bffTokens(email, chrome)
        val theirs = bffTokens(otherEmail, chrome)
        val target = newEmail()
        requestEmail(bearer(mine), target).andExpect { status { isAccepted() } }
        confirmEmail(bearer(theirs), confirmations.tokenFor(target)).andExpect { status { isBadRequest() } }
        requestEmail(bearer(mine), newEmail()).andExpect { status { isAccepted() } }
        requestEmail(bearer(mine), newEmail()).andExpect { status { isAccepted() } }
        requestEmail(bearer(mine), newEmail()).andExpect {
            status { isTooManyRequests() }
            jsonPath("$.code") { value("too_many_requests") }
        }
    }

    @Test
    fun `an address taken meanwhile is refused on confirmation`() {
        val (_, email) = createUser()
        val tokens = bffTokens(email, chrome)
        val target = newEmail()
        requestEmail(bearer(tokens), target).andExpect { status { isAccepted() } }
        val token = confirmations.tokenFor(target)
        jdbc
            .sql("insert into app_user (id, email, password_hash) values (?, ?, '!')")
            .params(UUID.randomUUID(), target)
            .update()
        confirmEmail(bearer(tokens), token).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("email_unavailable") }
        }
    }

    @Test
    fun `a delegated token and a token without a session are refused`() {
        val (id, _) = createUser()
        val delegated =
            jwt().jwt {
                it
                    .subject(id.toString())
                    .claim("sid", sessionOf(id))
                    .claim("act", mapOf("sub" to UUID.randomUUID().toString()))
                    .claim("delegation_id", "grant-1")
            }
        listOf("/v1/users/me/password", "/v1/users/me/email-change", "/v1/users/me/email-change/confirm").forEach { path ->
            mvc
                .post(path) {
                    with(delegated)
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(mapOf("newPassword" to newPassword, "email" to newEmail(), "token" to "x"))
                }.andExpect { status { isForbidden() } }
        }
        val noSession = jwt().jwt { it.subject(id.toString()) }
        mvc
            .post("/v1/users/me/password") {
                with(noSession)
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("newPassword" to newPassword))
            }.andExpect { status { isForbidden() } }
        mvc
            .post("/v1/users/me/email-change/confirm") {
                with(noSession)
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("token" to "x"))
            }.andExpect {
                status { isConflict() }
                jsonPath("$.code") { value("session_required") }
            }
    }
}
