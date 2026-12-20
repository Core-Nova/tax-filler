package bg.taxfiller.identity

import bg.taxfiller.identity.event.LoginAttemptListener
import bg.taxfiller.identity.event.NotifyPasswordResetNotifier
import bg.taxfiller.identity.event.OutboxEmailChannel
import bg.taxfiller.identity.model.OneTimeTokens
import bg.taxfiller.identity.service.UserService
import bg.taxfiller.messaging.EmailRequested
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.OutboxStore
import com.fasterxml.jackson.module.kotlin.readValue
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.http.MediaType
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.post
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/** D12: the password reset flow, through the public endpoints, with the clock moved by hand. */
@ExtendWith(OutputCaptureExtension::class)
class PasswordResetTest : IdentityTestBase() {
    @Autowired lateinit var resets: CapturingResetNotifier

    @Autowired lateinit var encoder: PasswordEncoder

    @Autowired
    @Qualifier("identityOutboxStore")
    lateinit var outboxStore: OutboxStore

    private val newPassword = "a much longer passphrase 42"
    private lateinit var start: Instant

    /** The clock is shared with the other tests of this context: these tests move it, then put it back. */
    @BeforeEach
    fun rememberClock() {
        start = clock.instant()
    }

    @AfterEach
    fun restoreClock() = clock.set(start)

    /** Each call comes from its own client address unless told otherwise, so the per-IP limit stays out of the way. */
    private fun requestReset(
        email: String,
        ip: String = "10.${(0..255).random()}.${(0..255).random()}.${(1..254).random()}",
    ): ResultActionsDsl =
        mvc.post("/v1/password-reset/requests") {
            contentType = MediaType.APPLICATION_JSON
            header("X-Client-Ip", ip)
            content = json.writeValueAsString(mapOf("email" to email))
        }

    private fun confirm(
        token: String,
        password: String = newPassword,
    ): ResultActionsDsl =
        mvc.post("/v1/password-reset/confirm") {
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("token" to token, "newPassword" to password))
        }

    private fun hashOf(id: UUID): String =
        jdbc
            .sql("select password_hash from app_user where id = ?")
            .param(id)
            .query(String::class.java)
            .single()

    private fun openTokens(id: UUID): Int =
        jdbc
            .sql("select count(*) from one_time_token where user_id = ? and purpose = 'reset_password' and used_at is null")
            .param(id)
            .query(Int::class.java)
            .single()

    @Test
    fun `an unknown address gets the same answer as a known one and no email`() {
        val (_, email) = createUser()
        val known = requestReset(email).andExpect { status { isAccepted() } }.andReturn().response
        val ghost = newEmail()
        val unknown = requestReset(ghost).andExpect { status { isAccepted() } }.andReturn().response

        unknown.contentAsString shouldBe known.contentAsString
        unknown.contentType shouldBe known.contentType
        known.contentAsString shouldBe """{"status":"reset_requested"}"""
        resets.sentTo(email) shouldHaveSize 1
        resets.sentTo(ghost) shouldHaveSize 0
    }

    @Test
    fun `an unverified account gets no email but the same answer`() {
        val email = newEmail()
        mvc.post("/v1/users") {
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("email" to email, "password" to PASSWORD))
        }
        requestReset(email).andExpect { status { isAccepted() } }
        resets.sentTo(email) shouldHaveSize 0
    }

    @Test
    fun `a deleted account gets no email`() {
        val (id, email) = createUser()
        jdbc.sql("update app_user set status = 'deleted' where id = ?").param(id).update()
        requestReset(email).andExpect { status { isAccepted() } }
        resets.sentTo(email) shouldHaveSize 0
    }

    @Test
    fun `the email asks for the web app reset page and the case of the address does not matter`() {
        val (id, email) = createUser()
        requestReset(email.uppercase()).andExpect { status { isAccepted() } }
        val sent = resets.sentTo(email).single()
        sent.userId shouldBe id
        sent.link shouldStartWith "${props.publicBaseUrl}/reset-password?token="
    }

    @Test
    fun `only the hash of the token is stored and it lives thirty minutes`() {
        val (id, email) = createUser()
        requestReset(email)
        val token = resets.tokenFor(email)
        val row =
            jdbc
                .sql(
                    "select token_hash, extract(epoch from (expires_at - created_at))::int as ttl " +
                        "from one_time_token where user_id = ? and purpose = 'reset_password'",
                ).param(id)
                .query { rs, _ -> rs.getString("token_hash") to rs.getInt("ttl") }
                .single()
        row.first shouldBe UserService.sha256(token)
        row.first shouldNotContain token
        row.second shouldBe 30 * 60
        token.length shouldBe 43 // 32 random bytes, base64url without padding
    }

    @Test
    fun `a reset sets the new password, ends every session and the token works once`() {
        val (id, email) = createUser()
        val tokens = bffTokens(email)
        val before = hashOf(id)
        requestReset(email)
        val token = resets.tokenFor(email)

        confirm(token).andExpect { status { isNoContent() } }

        (hashOf(id) != before) shouldBe true
        encoder.matches(newPassword, hashOf(id)) shouldBe true
        encoder.matches(PASSWORD, hashOf(id)) shouldBe false
        refresh(tokens["refresh_token"].asText()).andExpect { status { isBadRequest() } }
        confirm(token, "yet another long passphrase 7").andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("invalid_token") }
        }
        encoder.matches(newPassword, hashOf(id)) shouldBe true
    }

    @Test
    fun `another session of the same account is ended too`() {
        val (_, email) = createUser()
        val a = bffTokens(email)
        val b = bffTokens(email)
        requestReset(email)
        confirm(resets.tokenFor(email)).andExpect { status { isNoContent() } }
        refresh(a["refresh_token"].asText()).andExpect { status { isBadRequest() } }
        refresh(b["refresh_token"].asText()).andExpect { status { isBadRequest() } }
    }

    @Test
    fun `a token is refused after thirty minutes and accepted just before`() {
        val (_, email) = createUser()
        requestReset(email)
        val late = resets.tokenFor(email)
        clock.advance(Duration.ofMinutes(30).plusSeconds(1))
        confirm(late).andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("invalid_token") }
        }

        clock.advance(Duration.ofHours(2)) // clear the request window
        requestReset(email)
        val fresh = resets.tokenFor(email)
        clock.advance(Duration.ofMinutes(29))
        confirm(fresh).andExpect { status { isNoContent() } }
    }

    @Test
    fun `a new request ends the older link`() {
        val (id, email) = createUser()
        requestReset(email)
        val first = resets.tokenFor(email)
        requestReset(email)
        val second = resets.tokenFor(email)

        (first != second) shouldBe true
        openTokens(id) shouldBe 1
        confirm(first).andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("invalid_token") }
        }
        confirm(second).andExpect { status { isNoContent() } }
    }

    @Test
    fun `a successful reset ends the other open links`() {
        val (id, email) = createUser()
        requestReset(email)
        openTokens(id) shouldBe 1
        confirm(resets.tokenFor(email)).andExpect { status { isNoContent() } }
        openTokens(id) shouldBe 0
    }

    @Test
    fun `an unknown token and an empty token are invalid_token`() {
        confirm("no-such-token").andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("invalid_token") }
        }
        confirm("").andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("invalid_token") }
        }
    }

    @Test
    fun `a weak password is refused and the link stays usable`() {
        val (id, email) = createUser()
        val before = hashOf(id)
        requestReset(email)
        val token = resets.tokenFor(email)

        listOf("short", "", email, "password123").forEach {
            confirm(token, it).andExpect {
                status { isBadRequest() }
                jsonPath("$.code") { value("weak_password") }
            }
        }
        hashOf(id) shouldBe before
        confirm(token).andExpect { status { isNoContent() } }
    }

    @Test
    fun `a bad token wins over a weak password`() {
        confirm("no-such-token", "short").andExpect { jsonPath("$.code") { value("invalid_token") } }
    }

    @Test
    fun `a successful reset clears the failed-login lock`() {
        val (id, email) = createUser()
        repeat(LoginAttemptListener.MAX_FAILURES) {
            jdbc.sql("update app_user set failed_logins = failed_logins + 1 where id = ?").param(id).update()
        }
        jdbc
            .sql("update app_user set locked_until = ? where id = ?")
            .params(java.sql.Timestamp.from(clock.instant().plusSeconds(900)), id)
            .update()
        requestReset(email)

        confirm(resets.tokenFor(email)).andExpect { status { isNoContent() } }

        val row =
            jdbc
                .sql("select failed_logins, locked_until from app_user where id = ?")
                .param(id)
                .query { rs, _ -> rs.getInt("failed_logins") to rs.getTimestamp("locked_until") }
                .single()
        row.first shouldBe 0
        row.second shouldBe null
    }

    @Test
    fun `three requests an hour per address, the fourth sends nothing and answers the same, the window slides`() {
        val (_, email) = createUser()
        val answers =
            (1..4).map {
                requestReset(email)
                    .andExpect { status { isAccepted() } }
                    .andReturn()
                    .response.contentAsString
            }
        answers.toSet() shouldHaveSize 1
        resets.sentTo(email) shouldHaveSize 3

        clock.advance(Duration.ofMinutes(61))
        requestReset(email)
        resets.sentTo(email) shouldHaveSize 4
    }

    @Test
    fun `ten requests an hour per client address, known or not`() {
        val (_, email) = createUser()
        val ip = "203.0.113.${(1..254).random()}"
        repeat(10) { requestReset(newEmail(), ip).andExpect { status { isAccepted() } } }

        requestReset(email, ip).andExpect { status { isAccepted() } }
        resets.sentTo(email) shouldHaveSize 0

        requestReset(email, "198.51.100.${(1..254).random()}")
        resets.sentTo(email) shouldHaveSize 1

        clock.advance(Duration.ofMinutes(61))
        requestReset(email, ip)
        resets.sentTo(email) shouldHaveSize 2
    }

    @Test
    fun `the address limit counts unknown addresses too, so the limit reveals nothing`() {
        val ghost = newEmail()
        repeat(4) { requestReset(ghost).andExpect { status { isAccepted() } } }
        val counted =
            jdbc
                .sql("select count(*) from rate_limit_hit where scope = 'reset_address' and key_hash = ?")
                .param(
                    OneTimeTokens
                        .hash("address:$ghost"),
                ).query(Int::class.java)
                .single()
        counted shouldBe 3
    }

    @Test
    fun `neither the token nor the address nor the password reaches the log`(output: CapturedOutput) {
        val (_, email) = createUser()
        requestReset(email)
        val token = resets.tokenFor(email)
        confirm(token, "short")
        confirm(token)
        confirm("another-wrong-token-value")
        val log = output.all
        log shouldNotContain token
        log shouldNotContain UserService.sha256(token)
        log shouldNotContain email
        log shouldNotContain newPassword
    }

    @Test
    fun `the notify command names the template, carries only the link and reason,`() {
        val sent = CopyOnWriteArrayList<EmailRequested>()
        val notifier = NotifyPasswordResetNotifier({ _, command -> sent.add(command) }, props)
        val userId = UUID.randomUUID()
        val link = "http://localhost:8082/reset-password?token=abc"

        notifier.requestReset(userId, "who@example.test", link)

        val command = sent.single()
        command.template shouldBe "password_reset"
        command.locale shouldBe props.defaultLocale
        command.recipient.userId shouldBe userId
        command.params shouldBe mapOf("link" to link)
        command.reason shouldBe "password_reset.requested"
        UUID.fromString(command.messageId)
    }

    @Test
    fun `the wired notifier stores the command in the outbox under its message id and never publishes itself (OP18)`() {
        val notifier = NotifyPasswordResetNotifier(OutboxEmailChannel(outboxStore, json, clock), props)
        val userId = UUID.randomUUID()

        notifier.requestReset(userId, "c@example.test", "http://localhost:8082/reset-password?token=t")

        val (id, payload) =
            jdbc
                .sql("select id, payload::text from outbox_event where subject = ? and payload->'recipient'->>'userId' = ?")
                .params(NotifyContract.EMAIL_REQUESTED, userId.toString())
                .query { rs, _ -> rs.getObject(1, UUID::class.java) to rs.getString(2) }
                .single()
        val command = json.readValue<EmailRequested>(payload)
        command.messageId shouldBe id.toString()
        command.template shouldBe "password_reset"
    }

    @Test
    fun `the endpoints are public and exempt from csrf, and a malformed address is a validation error`() {
        mvc
            .post("/v1/password-reset/requests") {
                contentType = MediaType.APPLICATION_JSON
                content = """{"email":"not-an-address"}"""
            }.andExpect {
                status { isBadRequest() }
                jsonPath("$.code") { value("validation_failed") }
            }
        mvc
            .post("/v1/password-reset/confirm") {
                contentType = MediaType.APPLICATION_JSON
                content = """{"token":"x","newPassword":"y"}"""
            }.andExpect { status { isBadRequest() } }
    }
}
