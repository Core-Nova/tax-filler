package bg.taxfiller.notification

import bg.taxfiller.notification.entity.MessageLogEntity
import bg.taxfiller.notification.repository.MessageLogRepository
import bg.taxfiller.security.TestTokens
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.HttpHeaders
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import java.time.Instant
import java.util.UUID

/** M14: `GET /users/me/export` lists the caller's message log rows: template, locale, status, times; nothing else. */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class AccountExportTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var log: MessageLogRepository

    private fun bearer(sub: UUID) = "Bearer ${tokens.user(sub.toString())}"

    private fun message(
        user: UUID,
        template: String = "verify_email",
        status: String = "sent",
    ): String {
        val id = "msg-" + UUID.randomUUID()
        val now = Instant.parse("2026-11-20T10:00:00Z")
        log.insertIfAbsent(
            MessageLogEntity(id, template, "bg", user, status, "user.registered", "SMTP-SECRET-FAILURE", "provider-secret-id", 2, now, now),
        ) shouldBe true
        return id
    }

    private fun export(auth: String): ResultActionsDsl = mvc.get("/v1/users/me/export") { header("Authorization", auth) }

    @Test
    fun `the caller gets own rows with template, status and times, and no other person's`() {
        val me = UUID.randomUUID()
        val other = UUID.randomUUID()
        val mine = message(me)
        val theirs = message(other, "password_reset")
        val raw =
            export(bearer(me))
                .andExpect {
                    status { isOk() }
                    header { string(HttpHeaders.CACHE_CONTROL, "no-store") }
                    jsonPath("$.messages.length()") { value(1) }
                    jsonPath("$.messages[0].template") { value("verify_email") }
                    jsonPath("$.messages[0].locale") { value("bg") }
                    jsonPath("$.messages[0].status") { value("sent") }
                    jsonPath("$.messages[0].reason") { value("user.registered") }
                    jsonPath("$.messages[0].requestedAt") { value("2026-11-20T10:00:00Z") }
                }.andReturn()
                .response.contentAsString
        listOf(mine, theirs, other.toString(), "SMTP-SECRET-FAILURE", "provider-secret-id", "password_reset").forEach {
            raw shouldNotContain
                it
        }
    }

    @Test
    fun `nothing sent gives an empty list`() {
        export(bearer(UUID.randomUUID())).andExpect { jsonPath("$.messages.length()") { value(0) } }
    }

    @Test
    fun `a delegate is refused and a missing token is 401`() {
        val client = UUID.randomUUID()
        message(client)
        val delegated = tokens.delegated(client.toString(), UUID.randomUUID().toString(), setOf("case:read"), setOf(2026))
        export("Bearer $delegated").andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("owner_in_person_required") }
        }
        mvc.get("/v1/users/me/export").andExpect { status { isUnauthorized() } }
    }
}
