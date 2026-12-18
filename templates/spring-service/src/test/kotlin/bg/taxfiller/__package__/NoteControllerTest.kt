package bg.taxfiller.__package__

import bg.taxfiller.__package__.controller.NoteController
import bg.taxfiller.__package__.model.FeatureFlags
import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.authz.DecisionRecord
import bg.taxfiller.web.RequestIdFilter
import bg.taxfiller.web.WebAutoConfiguration
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotBeBlank
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.autoconfigure.ImportAutoConfiguration
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.util.UUID

/**
 * The web slice: the controller with libs/web's filters and `@Requires` enforcement, the real decision function and a
 * service over an in-memory repository. No database, NATS or identity-service needed.
 */
@WebMvcTest(NoteController::class)
@ImportAutoConfiguration(WebAutoConfiguration::class)
@Import(SliceBeans::class)
class NoteControllerTest {
    @Autowired
    lateinit var mvc: MockMvc

    @Autowired
    lateinit var tokens: TestTokens

    @Autowired
    lateinit var decisions: RecordedDecisions

    @Autowired
    lateinit var flags: SwitchableFlags

    @Autowired
    lateinit var notes: InMemoryNoteRepository

    private val person = UUID.randomUUID().toString()

    @BeforeEach
    fun reset() {
        decisions.records.clear()
        flags.on.clear()
        notes.clear()
    }

    @Test
    fun `no token is 401`() {
        mvc.get(NOTES).andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `the owner adds and lists their notes, under v1, with a request id`() {
        val token = tokens.user(person)
        mvc
            .post(NOTES) {
                header("Authorization", "Bearer $token")
                contentType = MediaType.APPLICATION_JSON
                content = """{"label":"  first  "}"""
            }.andExpect {
                status { isCreated() }
                jsonPath("$.label") { value("first") }
                jsonPath("$.createdAt") { value("2026-12-01T09:00:00Z") }
            }
        val result =
            mvc
                .get(NOTES) { header("Authorization", "Bearer $token") }
                .andExpect {
                    status { isOk() }
                    jsonPath("$.items.length()") { value(1) }
                }.andReturn()
        result.response.getHeader(RequestIdFilter.HEADER)!!.shouldNotBeBlank()
    }

    @Test
    fun `another person never sees the notes`() {
        mvc.post(NOTES) {
            header("Authorization", "Bearer ${tokens.user(person)}")
            contentType = MediaType.APPLICATION_JSON
            content = """{"label":"mine"}"""
        }
        mvc
            .get(NOTES) { header("Authorization", "Bearer ${tokens.user(UUID.randomUUID().toString())}") }
            .andExpect { jsonPath("$.items.length()") { value(0) } }
    }

    @Test
    fun `the decision is recorded on the token sub`() {
        mvc.post(NOTES) {
            header("Authorization", "Bearer ${tokens.user(person)}")
            contentType = MediaType.APPLICATION_JSON
            content = """{"label":"audited"}"""
        }
        val record = decisions.records.single()
        record.subject shouldBe person
        record.permission shouldBe "account.manage"
        record.result shouldBe DecisionRecord.RESULT_ALLOW
    }

    @Test
    fun `a delegate is refused, the permission is the owner's in person`() {
        val token = tokens.delegated(person, UUID.randomUUID().toString(), setOf("case:read"), setOf(YEAR))
        val result = mvc.get(NOTES) { header("Authorization", "Bearer $token") }.andReturn()
        listOf(FORBIDDEN, NOT_FOUND) shouldContain result.response.status
        decisions.records.single().result shouldBe DecisionRecord.RESULT_DENY
    }

    @Test
    fun `a blank label is 400`() {
        mvc
            .post(NOTES) {
                header("Authorization", "Bearer ${tokens.user(person)}")
                contentType = MediaType.APPLICATION_JSON
                content = """{"label":"   "}"""
            }.andExpect { status { isBadRequest() } }
    }

    @Test
    fun `the count is 404 while its flag is off`() {
        mvc
            .get("$NOTES/count") { header("Authorization", "Bearer ${tokens.user(person)}") }
            .andExpect { status { isNotFound() } }
    }

    @Test
    fun `the count answers once its flag is on`() {
        flags.on += FeatureFlags.NOTE_COUNT
        mvc
            .get("$NOTES/count") { header("Authorization", "Bearer ${tokens.user(person)}") }
            .andExpect {
                status { isOk() }
                jsonPath("$.count") { value(0) }
            }
    }

    private companion object {
        const val NOTES = "/v1/__short__/me/notes"
        const val YEAR = 2025
        const val FORBIDDEN = 403
        const val NOT_FOUND = 404
    }
}
