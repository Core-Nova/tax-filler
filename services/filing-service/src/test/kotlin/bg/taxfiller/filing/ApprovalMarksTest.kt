package bg.taxfiller.filing

import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.service.ProposalIntake
import bg.taxfiller.security.Scopes
import io.kotest.assertions.withClue
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.util.UUID

/**
 * N07: the case remembers who sent the return to the client and when, and who approved it and when; any change to the
 * case data (typed or confirmed document, details, answer) and the client's send-back clear both.
 */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class ApprovalMarksTest : StatusTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Autowired lateinit var intake: ProposalIntake

    private val preparerScopes = arrayOf(Scopes.CASE_READ, Scopes.CASE_WRITE, Scopes.FILING_PREPARE, Scopes.DOCUMENTS_WRITE)

    /** A case the accountant sent to the client and the client approved; returns the case and the accountant's id. */
    private fun approvedCase(owner: String): Pair<TaxCase, String> {
        val accountant = accountant()
        val case = completeCase(owner)
        transition(case.id, bearer(owner), "ready_for_review").andExpect { status { isOk() } }
        transition(case.id, delegated(owner, accountant, *preparerScopes), "awaiting_client_approval").andExpect { status { isOk() } }
        transition(case.id, bearer(owner), "approved").andExpect { status { isOk() } }
        return cases.find(case.id)!! to accountant
    }

    private fun assertCleared(caseId: UUID) {
        val case = cases.find(caseId)!!
        case.status shouldBe "in_progress"
        case.prepared shouldBe null
        case.approval shouldBe null
        mvc
            .get("/v1/cases/$caseId") { header("Authorization", bearer(case.taxpayerId.toString())) }
            .andExpect { jsonPath("$.preparedBy") { doesNotExist() } }
            .andExpect { jsonPath("$.approvedAt") { doesNotExist() } }
    }

    private fun sendBack(
        caseId: UUID,
        owner: String,
    ): ResultActionsDsl =
        mvc.post("/v1/cases/$caseId/transitions") {
            header("Authorization", bearer(owner))
            contentType = MediaType.APPLICATION_JSON
            content = """{"to":"in_progress","note":"Please check."}"""
        }

    @Test
    fun `sending to the client records the preparer and approving records the client, both in the case response`() {
        val owner = user()
        val accountant = accountant()
        val case = completeCase(owner)
        transition(case.id, bearer(owner), "ready_for_review").andExpect { status { isOk() } }

        transition(case.id, delegated(owner, accountant, *preparerScopes), "awaiting_client_approval")
            .andExpect { status { isOk() } }
            .andExpect { jsonPath("$.preparedBy") { value(accountant) } }
            .andExpect { jsonPath("$.preparedAt") { exists() } }
            .andExpect { jsonPath("$.approvedBy") { doesNotExist() } }
        transition(case.id, bearer(owner), "approved")
            .andExpect { status { isOk() } }
            .andExpect { jsonPath("$.preparedBy") { value(accountant) } }
            .andExpect { jsonPath("$.approvedBy") { value(owner) } }
            .andExpect { jsonPath("$.approvedAt") { exists() } }
        val stored = cases.find(case.id)!!
        stored.prepared!!.by.toString() shouldBe accountant
        stored.approval!!.by.toString() shouldBe owner
        stored.approval!!.at shouldNotBe null
    }

    @Test
    fun `a typed document after approval voids the approval and clears the marks`() {
        val owner = user()
        val (case, accountant) = approvedCase(owner)
        manual(delegated(owner, accountant, *preparerScopes), case.id, UUID.randomUUID(), "other", """{"description":"rent"}""")
            .andExpect { status { isOk() } }
        assertCleared(case.id)
    }

    @Test
    fun `confirming a scanned upload after approval voids the approval and clears the marks`() {
        val owner = user()
        val (case, _) = approvedCase(owner)
        val document = UUID.randomUUID()
        intake.handle("document.extracted", extractedEvent(case, document))
        withClue("a scan waiting for confirmation is not case data yet") { cases.find(case.id)!!.approval shouldNotBe null }
        confirm(bearer(owner), case.id, document, """{"employer_eik":"${synthetic.eik()}","taxable_income":"100.00"}""")
            .andExpect { status { isOk() } }
        assertCleared(case.id)
    }

    @Test
    fun `a change of details after approval voids the approval and clears the marks`() {
        val owner = user()
        val (case, _) = approvedCase(owner)
        putDetails(case.id, bearer(owner)).andExpect { status { isOk() } }
        assertCleared(case.id)
    }

    @Test
    fun `an answer after approval voids the approval and clears the marks`() {
        val owner = user()
        val (case, accountant) = approvedCase(owner)
        putAnswer(case.id, delegated(owner, accountant, Scopes.CASE_WRITE)).andExpect { status { isOk() } }
        assertCleared(case.id)
    }

    @Test
    fun `the client's send-back clears the preparer`() {
        val owner = user()
        val case = completeCase(owner)
        transition(case.id, bearer(owner), "ready_for_review").andExpect { status { isOk() } }
        transition(case.id, delegated(owner, accountant(), *preparerScopes), "awaiting_client_approval").andExpect { status { isOk() } }
        sendBack(case.id, owner).andExpect { status { isOk() } }
        assertCleared(case.id)
    }
}
