package bg.taxfiller.admin

import bg.taxfiller.security.Role
import bg.taxfiller.security.TestTokens
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.context.annotation.Import
import org.springframework.http.HttpHeaders
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import java.util.UUID

/**
 * V49: `GET /v1/users/me/export` gives a person their own support thread, in person only, with the flag
 * `support.help_center` off (its default; nothing here switches it on), and never who answered or closed a request.
 */
@SpringBootTest(properties = ["taxfiller.admin.nats.enabled=false"])
@AutoConfigureMockMvc
@Import(TestBeans::class)
@ExtendWith(OutputCaptureExtension::class)
class AccountExportTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)

        const val STAFF = "staff-member-4711"
        const val MESSAGE = "Synthetic question 5b2e about my account"
        const val ANSWER = "Synthetic answer 8d4c from support"
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var jdbc: JdbcTemplate

    @Autowired lateinit var json: ObjectMapper

    private val carol = "00000000-0000-4000-8000-00000000f001"
    private val dave = "00000000-0000-4000-8000-00000000f002"

    @BeforeEach
    fun clean() {
        jdbc.update("delete from support_request where owner_id in (?, ?)", carol, dave)
    }

    private fun export(token: String): ResultActionsDsl = mvc.get("/v1/users/me/export") { header("Authorization", "Bearer $token") }

    private fun exported(token: String): JsonNode =
        json.readTree(
            export(token)
                .andExpect { status { isOk() } }
                .andReturn()
                .response
                .getContentAsString(Charsets.UTF_8),
        )

    /** A closed request of [owner] with one staff answer. */
    private fun thread(
        owner: String,
        message: String,
    ): UUID {
        val id = UUID.randomUUID()
        jdbc.update(
            "insert into support_request (id, owner_id, category, message, status, created_at, updated_at, closed_at, closed_by) " +
                "values (?, ?, 'account', ?, 'closed', '2026-12-01T10:00:00Z', '2026-12-02T10:00:00Z', '2026-12-02T10:00:00Z', ?)",
            id,
            owner,
            message,
            STAFF,
        )
        jdbc.update(
            "insert into support_reply (id, request_id, author_id, message, created_at) values (?, ?, ?, ?, '2026-12-02T09:00:00Z')",
            UUID.randomUUID(),
            id,
            STAFF,
            ANSWER,
        )
        return id
    }

    @Test
    fun `the person gets their messages and the answers, never a staff id or another person's thread`(output: CapturedOutput) {
        val mine = thread(carol, MESSAGE)
        val theirs = thread(dave, "Synthetic text of somebody else")

        export(tokens.user(carol)).andExpect { header { string(HttpHeaders.CACHE_CONTROL, "no-store") } }
        val body = exported(tokens.user(carol))

        val request = body["requests"].toList().shouldHaveSize(1).single()
        request["id"].asText() shouldBe mine.toString()
        request["message"].asText() shouldBe MESSAGE
        request["status"].asText() shouldBe "closed"
        request["replies"].single()["message"].asText() shouldBe ANSWER
        body.toString() shouldNotContain STAFF
        body.toString() shouldNotContain theirs.toString()
        output.all shouldContain "data exported user=$carol support requests=1"
        output.all shouldNotContain MESSAGE
        output.all shouldNotContain ANSWER
    }

    @Test
    fun `a person who never wrote to support gets an empty list`() {
        exported(tokens.user(dave))["requests"].toList() shouldHaveSize 0
    }

    @Test
    fun `an accountant acting for the person is refused, staff get only their own thread, no token is 401`() {
        thread(carol, MESSAGE)
        export(tokens.delegated(carol, "acc-1", setOf("case:read", "documents:read"), setOf(2026))).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("owner_in_person_required") }
        }
        exported(tokens.user("support-9", setOf(Role.SUPPORT)))["requests"].toList() shouldHaveSize 0
        mvc.get("/v1/users/me/export").andExpect { status { isUnauthorized() } }
    }
}
