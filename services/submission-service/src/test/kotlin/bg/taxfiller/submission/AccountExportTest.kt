package bg.taxfiller.submission

import bg.taxfiller.security.TestTokens
import bg.taxfiller.submission.entity.PreparationEntity
import bg.taxfiller.submission.repository.PreparationRepository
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

/** M14: `GET /users/me/export` lists the owner's preparations with PDF links, never the snapshot. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(SubmissionTestBeans::class)
class AccountExportTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { SubmissionTestDatabase.url }
            registry.add("spring.flyway.default-schema") { SubmissionTestDatabase.schema }
        }
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var repository: PreparationRepository

    private fun bearer(sub: UUID) = "Bearer ${tokens.user(sub.toString())}"

    private fun preparation(taxpayer: UUID): UUID {
        val id = UUID.randomUUID()
        repository.insert(
            PreparationEntity(
                id = id,
                caseId = UUID.randomUUID(),
                caseVersion = 1,
                taxYear = 2026,
                currency = "EUR",
                rulePackVersion = "2026.0.4",
                taxpayerSub = taxpayer,
                preparedBy = taxpayer,
                idempotencyKey = null,
                snapshot = """{"taxYear":2026,"computation":${SampleData.computation()}}""",
                snapshotSha256 = "0".repeat(64),
                createdAt = Instant.parse("2026-12-09T10:00:00Z"),
            ),
        ) shouldBe true
        return id
    }

    private fun export(auth: String): ResultActionsDsl = mvc.get("/v1/users/me/export") { header("Authorization", auth) }

    @Test
    fun `the owner gets own preparations with a pdf path, and no snapshot or figures`() {
        val me = UUID.randomUUID()
        val mine = preparation(me)
        val theirs = preparation(UUID.randomUUID())
        val raw =
            export(bearer(me))
                .andExpect {
                    status { isOk() }
                    header { string(HttpHeaders.CACHE_CONTROL, "no-store") }
                    jsonPath("$.preparations.length()") { value(1) }
                    jsonPath("$.preparations[0].id") { value(mine.toString()) }
                    jsonPath("$.preparations[0].taxYear") { value(2026) }
                    jsonPath("$.preparations[0].status") { value("prepared") }
                    jsonPath("$.preparations[0].pdfPath") { value("/v1/preparations/$mine/form.pdf") }
                    jsonPath("$.preparations[0].channels[0]") { value("electronic") }
                }.andReturn()
                .response.contentAsString
        raw shouldNotContain theirs.toString()
        raw shouldNotContain "snapshot"
        raw shouldNotContain SampleData.SECRET_VALUE
    }

    @Test
    fun `nothing prepared gives an empty list`() {
        export(bearer(UUID.randomUUID())).andExpect {
            status { isOk() }
            jsonPath("$.preparations.length()") { value(0) }
        }
    }

    @Test
    fun `a delegate is refused, a missing token is 401`() {
        val client = UUID.randomUUID()
        preparation(client)
        val token = tokens.delegated(client.toString(), UUID.randomUUID().toString(), setOf("filing:prepare", "case:read"), setOf(2026))
        export("Bearer $token").andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("owner_in_person_required") }
        }
        mvc.get("/v1/users/me/export").andExpect { status { isUnauthorized() } }
    }
}
