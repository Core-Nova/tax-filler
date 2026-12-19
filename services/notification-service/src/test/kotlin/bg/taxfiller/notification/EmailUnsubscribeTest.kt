package bg.taxfiller.notification

import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.notification.crypto.HmacUnsubscribeTokens
import bg.taxfiller.notification.event.ErasureEventRecorder
import bg.taxfiller.notification.model.EmailCategory
import bg.taxfiller.notification.model.EmailRequest
import bg.taxfiller.notification.model.UnsubscribeTokens
import bg.taxfiller.notification.repository.ErasureRepository
import bg.taxfiller.notification.service.EmailDispatchService
import bg.taxfiller.notification.service.UserErasureService
import bg.taxfiller.security.TestTokens
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.put
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** U11: one-click unsubscribe, the `List-Unsubscribe` headers and the e-mail preferences per category. */
@SpringBootTest(
    properties = [
        "taxfiller.notification.nats.enabled=false",
        "taxfiller.notification.email.unsubscribe-secret=test-unsubscribe-secret",
        "taxfiller.notification.email.public-base=https://notify.taxfiller.test/",
    ],
)
@AutoConfigureMockMvc
@Import(TestBeans::class, NoticeTestBeans::class)
class EmailUnsubscribeTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var dispatch: EmailDispatchService

    @Autowired lateinit var sender: CapturingEmailSender

    @Autowired lateinit var flags: FakeFlags

    @Autowired lateinit var clock: MutableClock

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var tokens: UnsubscribeTokens

    @Autowired lateinit var erasures: ErasureRepository

    @Autowired lateinit var testTokens: TestTokens

    private val start = Instant.parse("2026-12-09T10:00:00Z")

    @BeforeEach
    fun on() {
        flags.on = true
        clock.now = start
    }

    @AfterEach
    fun back() {
        clock.now = start
    }

    private fun send(
        user: UUID,
        address: String,
        template: String,
    ): String {
        val id = "msg-" + UUID.randomUUID()
        dispatch.handle(EmailRequest(id, template, "bg", user, address, RealTemplates.repository.find(template)!!.sampleParams(), "test"))
        return jdbc
            .sql("select status from message_log where message_id = ?")
            .param(id)
            .query(String::class.java)
            .single()
    }

    private fun address() = "unsub-${UUID.randomUUID()}@example.test"

    private fun preferenceRows(user: UUID): Int =
        jdbc
            .sql("select count(*) from email_preference where account_id = ?")
            .param(user)
            .query(Int::class.java)
            .single()

    private fun path(token: String) = "/v1/email/unsubscribe/$token"

    @Test
    fun `reminder mail carries the one-click headers and security and invitation mail does not`() {
        val user = UUID.randomUUID()
        val address = address()
        send(user, address, "document_ready") shouldBe "sent"
        val headers = sender.to(address).single().headers
        val url = headers.getValue("List-Unsubscribe")
        url shouldContain "<https://notify.taxfiller.test/v1/email/unsubscribe/"
        url.startsWith("<") shouldBe true
        url.endsWith(">") shouldBe true
        headers["List-Unsubscribe-Post"] shouldBe "List-Unsubscribe=One-Click"
        val claim = tokens.verify(url.substringAfterLast('/').removeSuffix(">"))!!
        claim.accountId shouldBe user
        claim.category shouldBe EmailCategory.REMINDERS
        claim.expiresAt shouldBe start.plus(Duration.ofDays(90))

        val security = listOf("verify_email", "password_reset", "password_changed", "new_sign_in", "two_factor_changed")
        (security + listOf("welcome", "firm_invitation")).forEach {
            val other = address()
            send(user, other, it) shouldBe "sent"
            sender.to(other).single().headers shouldBe emptyMap()
        }
    }

    @Test
    fun `with the flag off no header is added and nothing is answered`() {
        flags.on = false
        val address = address()
        send(UUID.randomUUID(), address, "document_ready") shouldBe "sent"
        sender.to(address).single().headers shouldBe emptyMap()
        val token = tokens.issue(UUID.randomUUID(), EmailCategory.REMINDERS)
        mvc.get(path(token)).andExpect { status { isNotFound() } }
        mvc.post(path(token)).andExpect { status { isNotFound() } }
        mvc
            .get("/v1/email-preferences") { header("Authorization", "Bearer ${testTokens.user(UUID.randomUUID().toString())}") }
            .andExpect { status { isNotFound() } }
    }

    @Test
    fun `a GET changes nothing and a POST works without sign-in and gives the same answer every time`() {
        val user = UUID.randomUUID()
        val token = tokens.issue(user, EmailCategory.REMINDERS)
        mvc.get(path(token)).andExpect {
            status { isOk() }
            jsonPath("$.category") { value("reminders") }
            jsonPath("$.subscribed") { value(true) }
        }
        preferenceRows(user) shouldBe 0
        repeat(2) {
            mvc
                .post(path(token)) {
                    contentType = MediaType.APPLICATION_FORM_URLENCODED
                    content = "List-Unsubscribe=One-Click"
                }.andExpect {
                    status { isOk() }
                    jsonPath("$.category") { value("reminders") }
                    jsonPath("$.subscribed") { value(false) }
                }
        }
        preferenceRows(user) shouldBe 1
        mvc.get(path(token)).andExpect { jsonPath("$.subscribed") { value(false) } }
    }

    @Test
    fun `an unsubscribed category is not sent and the log says so, other categories still are`() {
        val user = UUID.randomUUID()
        val address = address()
        mvc.post(path(tokens.issue(user, EmailCategory.REMINDERS))).andExpect { status { isOk() } }
        send(user, address, "document_ready") shouldBe "unsubscribed"
        send(user, address, "return_unfinished") shouldBe "unsubscribed"
        send(user, address, "welcome") shouldBe "sent"
        send(user, address, "verify_email") shouldBe "sent"
        send(user, address, "password_reset") shouldBe "sent"
        sender.to(address).size shouldBe 3
        val other = address()
        send(UUID.randomUUID(), other, "document_ready") shouldBe "sent"
    }

    @Test
    fun `bad, altered, expired and unsubscribable-never tokens are refused and write nothing`() {
        val user = UUID.randomUUID()
        val good = tokens.issue(user, EmailCategory.REMINDERS)
        val altered = good.dropLast(2) + (if (good.endsWith("AA")) "BB" else "AA")
        val forged = HmacUnsubscribeTokens("another-secret", clock, Duration.ofDays(1)).issue(user, EmailCategory.REMINDERS)
        val security = tokens.issue(user, EmailCategory.SECURITY)
        listOf("garbage", altered, forged, security, "a.b.c").forEach {
            mvc.post(path(it)).andExpect {
                status { isBadRequest() }
                jsonPath("$.code") { value("invalid_token") }
            }
            mvc.get(path(it)).andExpect { status { isBadRequest() } }
        }
        clock.now = start.plus(Duration.ofDays(91))
        mvc.post(path(good)).andExpect { status { isBadRequest() } }
        preferenceRows(user) shouldBe 0
    }

    @Test
    fun `an erased account gets nothing written by an old link`() {
        val user = UUID.randomUUID()
        val token = tokens.issue(user, EmailCategory.REMINDERS)
        UserErasureService(
            erasures,
            object : ErasureEventRecorder {
                override fun erasureCompleted(
                    userId: UUID,
                    at: Instant,
                ) = Unit
            },
            object : TransactionRunner {
                override fun <T> inTransaction(block: () -> T): T = block()
            },
            clock,
        ).erase(user)
        mvc.post(path(token)).andExpect { status { isOk() } }
        preferenceRows(user) shouldBe 0
    }

    @Test
    fun `the e-mail preferences list every category and switch only the optional ones`() {
        val me = UUID.randomUUID()
        val auth = "Bearer ${testTokens.user(me.toString())}"
        mvc.get("/v1/email-preferences") { header("Authorization", auth) }.andExpect {
            status { isOk() }
            jsonPath("$.categories[?(@.category == 'reminders')].enabled") { value(true) }
            jsonPath("$.categories[?(@.category == 'reminders')].optional") { value(true) }
            jsonPath("$.categories[?(@.category == 'security')].optional") { value(false) }
        }
        mvc
            .put("/v1/email-preferences") {
                header("Authorization", auth)
                contentType = MediaType.APPLICATION_JSON
                content = """{"settings":[{"category":"reminders","enabled":false}]}"""
            }.andExpect { jsonPath("$.categories[?(@.category == 'reminders')].enabled") { value(false) } }
        send(me, address(), "document_ready") shouldBe "unsubscribed"
        mvc
            .put("/v1/email-preferences") {
                header("Authorization", auth)
                contentType = MediaType.APPLICATION_JSON
                content = """{"settings":[{"category":"reminders","enabled":true}]}"""
            }.andExpect { jsonPath("$.categories[?(@.category == 'reminders')].enabled") { value(true) } }
        send(me, address(), "document_ready") shouldBe "sent"
    }

    @Test
    fun `security mail cannot be switched off and unknown categories are refused`() {
        val me = UUID.randomUUID()
        val auth = "Bearer ${testTokens.user(me.toString())}"
        val cases = listOf("security" to "setting_locked", "transactional" to "setting_locked", "marketing" to "unknown_category")
        cases.forEach { (category, code) ->
            mvc
                .put("/v1/email-preferences") {
                    header("Authorization", auth)
                    contentType = MediaType.APPLICATION_JSON
                    content = """{"settings":[{"category":"$category","enabled":false}]}"""
                }.andExpect {
                    status { isBadRequest() }
                    jsonPath("$.errors[0].field") { value("settings[0].category") }
                    jsonPath("$.errors[0].code") { value(code) }
                }
        }
        preferenceRows(me) shouldBe 0
        mvc.get("/v1/email-preferences").andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `tokens expire and are tied to account and category`() {
        val local = HmacUnsubscribeTokens("s", clock, Duration.ofHours(1))
        val user = UUID.randomUUID()
        val token = local.issue(user, EmailCategory.REMINDERS)
        local.verify(token)?.accountId shouldBe user
        local.verify(token)?.category shouldBe EmailCategory.REMINDERS
        clock.now = start.plus(Duration.ofHours(2))
        local.verify(token) shouldBe null
        HmacUnsubscribeTokens("", Clock.fixed(start, ZoneOffset.UTC), Duration.ofHours(1)).available shouldBe false
        token shouldNotContain user.toString()
    }
}
