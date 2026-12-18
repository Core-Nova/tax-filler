package bg.taxfiller.filing

import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.CaseTransitions
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.service.ProposalIntake
import bg.taxfiller.jurisdictions.bg.testing.Synthetic
import bg.taxfiller.security.Scopes
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.assertions.withClue
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.put
import java.util.UUID

/** Helpers for the tests that move a case through its statuses and read the outbox. */
abstract class StatusTestBase : DocumentsTestBase() {
    @Autowired lateinit var engine: FakeEngine

    private val person = Synthetic(21).person()
    private var savedMissing: List<Map<String, Any>> = emptyList()

    @BeforeEach
    fun rememberEngine() {
        savedMissing = engine.missingFromEngine
        engine.reset()
    }

    @AfterEach
    fun restoreEngine() {
        engine.missingFromEngine = savedMissing
    }

    protected fun accountant() = UUID.randomUUID().toString()

    protected fun transition(
        caseId: UUID,
        auth: String,
        to: String,
        ifMatch: Int? = null,
    ): ResultActionsDsl =
        mvc.post("/v1/cases/$caseId/transitions") {
            header("Authorization", auth)
            ifMatch?.let { header("If-Match", "\"$it\"") }
            contentType = MediaType.APPLICATION_JSON
            content = """{"to":"$to"}"""
        }

    protected fun putDetails(
        caseId: UUID,
        auth: String,
    ): ResultActionsDsl =
        mvc.put("/v1/cases/$caseId/details") {
            header("Authorization", auth)
            contentType = MediaType.APPLICATION_JSON
            content =
                """
                {"firstName":"${person.firstName}","middleName":"${person.middleName}","lastName":"${person.familyName.filter {
                    it
                        .isLetter()
                }}",
                 "egn":"${person.egn}","iban":"${person.iban}","address":"гр. Примерград, ул. Тестова 1"}
                """.trimIndent()
        }

    protected fun putAnswer(
        caseId: UUID,
        auth: String,
        value: String = "b",
    ): ResultActionsDsl =
        mvc.put("/v1/cases/$caseId/answers/Q1") {
            header("Authorization", auth)
            contentType = MediaType.APPLICATION_JSON
            content = """{"value":"$value"}"""
        }

    /** A case with nothing missing: the engine lists nothing and the taxpayer's details are stored. */
    protected fun completeCase(owner: String): TaxCase {
        engine.missingFromEngine = emptyList()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner)).andExpect { status { isOk() } }
        return cases.find(case.id)!!
    }

    protected fun statusOf(caseId: UUID): String = cases.find(caseId)!!.status

    protected fun setStatus(
        caseId: UUID,
        status: CaseStatus,
    ) {
        jdbc.sql("update tax_case set status = ? where id = ?").params(status.wire, caseId).update()
    }

    /** The payloads of the outbox rows of [subject] for this case, oldest first. */
    protected fun outbox(
        subject: String,
        caseId: UUID,
    ): List<JsonNode> =
        jdbc
            .sql("select payload::text from outbox_event where subject = ? and payload->>'caseId' = ? order by created_at, id")
            .params(subject, caseId.toString())
            .query(String::class.java)
            .list()
            .map { json.readTree(it) }
}

class CaseTransitionTableTest {
    @Test
    fun `the allowed pairs are exactly the machine of the design`() {
        val pairs = CaseTransitions.ALLOWED.flatMap { (from, targets) -> targets.map { from.wire to it.wire } }
        pairs shouldContainExactlyInAnyOrder
            listOf(
                "in_progress" to "ready_for_review",
                "in_progress" to "abandoned",
                "ready_for_review" to "prepared",
                "ready_for_review" to "awaiting_client_approval",
                "ready_for_review" to "in_progress",
                "ready_for_review" to "abandoned",
                "prepared" to "awaiting_client_approval",
                "prepared" to "filed",
                "prepared" to "in_progress",
                "prepared" to "abandoned",
                "awaiting_client_approval" to "approved",
                "awaiting_client_approval" to "in_progress",
                "awaiting_client_approval" to "abandoned",
                "approved" to "filing",
                "approved" to "filed",
                "approved" to "in_progress",
                "approved" to "abandoned",
                "filing" to "filed",
                "filed" to "closed",
                "filed" to "correcting",
                "correcting" to "filed",
            )
    }

    @Test
    fun `every other pair is refused, a status never moves to itself, and closed and abandoned are terminal`() {
        val refused =
            CaseStatus.entries.flatMap { from -> CaseStatus.entries.map { to -> from to to } }.filterNot { (from, to) ->
                to in CaseTransitions.ALLOWED.getValue(from)
            }
        refused.size shouldBe CaseStatus.entries.size * CaseStatus.entries.size - 21
        refused.none { (from, to) -> CaseTransitions.isAllowed(from, to) } shouldBe true
        CaseStatus.entries.none { CaseTransitions.isAllowed(it, it) } shouldBe true
        CaseTransitions.ALLOWED.getValue(CaseStatus.CLOSED) shouldBe emptySet()
        CaseTransitions.ALLOWED.getValue(CaseStatus.ABANDONED) shouldBe emptySet()
    }

    @Test
    fun `the endpoint and the automatic drop only use transitions of the machine`() {
        CaseTransitions.VIA_ENDPOINT.forEach { (from, targets) ->
            targets.forEach { CaseTransitions.isAllowed(from, it) shouldBe true }
        }
        CaseTransitions.DROPS_ON_CHANGE.forEach { CaseTransitions.isAllowed(it, CaseStatus.IN_PROGRESS) shouldBe true }
        CaseStatus.entries.filter { !it.dataEditable } shouldContainExactlyInAnyOrder
            listOf(CaseStatus.FILING, CaseStatus.FILED, CaseStatus.CLOSED, CaseStatus.ABANDONED)
    }
}

@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class StatusMachineTest : StatusTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Test
    fun `a complete case goes to ready for review and prepared without a new version`() {
        val owner = user()
        val case = completeCase(owner)
        val auth = bearer(owner)

        transition(case.id, auth, "ready_for_review", case.version)
            .andExpect { status { isOk() } }
            .andExpect { jsonPath("$.status") { value("ready_for_review") } }
            .andExpect { jsonPath("$.version") { value(case.version) } }
        transition(case.id, auth, "prepared", case.version)
            .andExpect { status { isOk() } }
            .andExpect { jsonPath("$.status") { value("prepared") } }
        statusOf(case.id) shouldBe "prepared"
        version(case.id) shouldBe case.version
    }

    @Test
    fun `each of the three live statuses can be abandoned by the owner`() {
        listOf(CaseStatus.IN_PROGRESS, CaseStatus.READY_FOR_REVIEW, CaseStatus.PREPARED).forEach { from ->
            val owner = user()
            val case = newCase(owner)
            setStatus(case.id, from)
            transition(case.id, bearer(owner), "abandoned").andExpect { jsonPath("$.status") { value("abandoned") } }
            statusOf(case.id) shouldBe "abandoned"
        }
    }

    @Test
    fun `every pair the endpoint does not allow is refused with illegal_transition and changes nothing`() {
        val owner = user()
        val case = newCase(owner)
        val auth = bearer(owner)
        var refused = 0
        for (from in CaseStatus.entries) {
            for (to in CaseStatus.entries) {
                if (CaseTransitions.isViaEndpoint(from, to)) continue
                setStatus(case.id, from)
                transition(case.id, auth, to.wire)
                    .andExpect { status { isConflict() } }
                    .andExpect { jsonPath("$.code") { value("illegal_transition") } }
                    .andExpect { jsonPath("$.detail") { value("from=${from.wire} to=${to.wire}") } }
                statusOf(case.id) shouldBe from.wire
                refused++
            }
        }
        refused shouldBe CaseStatus.entries.size * CaseStatus.entries.size - 13
    }

    @Test
    fun `ready for review is refused while items are missing`() {
        val owner = user()
        val case = newCase(owner)
        // the engine still lists Q3 and no details are stored
        transition(case.id, bearer(owner), "ready_for_review")
            .andExpect { status { isConflict() } }
            .andExpect { jsonPath("$.code") { value("case_not_complete") } }
        statusOf(case.id) shouldBe "in_progress"

        engine.missingFromEngine = emptyList()
        // names, personal number and address are still missing
        transition(case.id, bearer(owner), "ready_for_review").andExpect { status { isConflict() } }
        putDetails(case.id, bearer(owner)).andExpect { status { isOk() } }
        transition(case.id, bearer(owner), "ready_for_review").andExpect { status { isOk() } }
    }

    @Test
    fun `a data write drops ready and prepared cases back to in_progress and bumps the version`() {
        val writes: List<Pair<String, (UUID, String) -> ResultActionsDsl>> =
            listOf(
                "answer" to { id, auth -> putAnswer(id, auth) },
                "details" to { id, auth -> putDetails(id, auth) },
                "manual document" to { id, auth -> manual(auth, id, UUID.randomUUID(), "other", """{"description":"x"}""") },
                "confirmed proposal" to { id, auth -> confirmProposal(id, auth) },
            )
        for ((name, write) in writes) {
            for (from in listOf(CaseStatus.READY_FOR_REVIEW, CaseStatus.PREPARED)) {
                val owner = user()
                val case = newCase(owner)
                setStatus(case.id, from)
                write(case.id, bearer(owner)).andExpect { status { isOk() } }
                withClue("$name from ${from.wire}") {
                    statusOf(case.id) shouldBe "in_progress"
                    version(case.id) shouldBe case.version + 1
                }
                val changed = outbox("case.status_changed", case.id).single()
                changed["from"].asText() shouldBe from.wire
                changed["to"].asText() shouldBe "in_progress"
                changed["version"].asInt() shouldBe case.version + 1
                changed["actorId"].asText() shouldBe owner
            }
        }
    }

    private fun confirmProposal(
        caseId: UUID,
        auth: String,
    ): ResultActionsDsl {
        val case = cases.find(caseId)!!
        val doc = UUID.randomUUID()
        intake.handle("document.extracted", extractedEvent(case, doc))
        return confirm(auth, caseId, doc, """{"employer_eik":"${synthetic.eik()}","taxable_income":"10"}""")
    }

    @Autowired lateinit var intake: ProposalIntake

    @Test
    fun `a write on an in_progress case records no status change`() {
        val owner = user()
        val case = newCase(owner)
        putAnswer(case.id, bearer(owner)).andExpect { status { isOk() } }
        outbox("case.status_changed", case.id).size shouldBe 0
    }

    @Test
    fun `a delegate drop names the accountant as the actor`() {
        val owner = user()
        val accountant = accountant()
        val case = newCase(owner)
        setStatus(case.id, CaseStatus.PREPARED)
        val auth = "Bearer ${tokens.delegated(owner, accountant, setOf(Scopes.CASE_WRITE), setOf(2026))}"
        putAnswer(case.id, auth).andExpect { status { isOk() } }
        outbox("case.status_changed", case.id).single()["actorId"].asText() shouldBe accountant
    }

    @Test
    fun `abandoning is for the owner in person, a delegate with write scope gets 403`() {
        val owner = user()
        val case = newCase(owner)
        val delegate = "Bearer ${tokens.delegated(owner, accountant(), setOf(Scopes.CASE_WRITE, Scopes.CASE_READ), setOf(2026))}"
        transition(case.id, delegate, "abandoned")
            .andExpect { status { isForbidden() } }
            .andExpect { jsonPath("$.code") { value("owner_in_person_required") } }
        statusOf(case.id) shouldBe "in_progress"
    }

    @Test
    fun `a delegate with write and read scope may move a complete case to ready for review, one without write gets 403`() {
        val owner = user()
        val case = completeCase(owner)
        val reader = "Bearer ${tokens.delegated(owner, accountant(), setOf(Scopes.CASE_READ), setOf(2026))}"
        transition(case.id, reader, "ready_for_review").andExpect { status { isForbidden() } }
        val writer = "Bearer ${tokens.delegated(owner, accountant(), setOf(Scopes.CASE_WRITE, Scopes.CASE_READ), setOf(2026))}"
        transition(case.id, writer, "ready_for_review").andExpect { status { isOk() } }
        transition(case.id, bearer(user()), "prepared").andExpect { status { isNotFound() } }
    }

    @Test
    fun `an abandoned case is terminal and refuses data writes`() {
        val owner = user()
        val case = newCase(owner)
        val auth = bearer(owner)
        transition(case.id, auth, "abandoned").andExpect { status { isOk() } }
        transition(case.id, auth, "in_progress").andExpect { status { isConflict() } }
        putAnswer(case.id, auth)
            .andExpect { status { isConflict() } }
            .andExpect { jsonPath("$.code") { value("case_not_editable") } }
        statusOf(case.id) shouldBe "abandoned"
        version(case.id) shouldBe case.version
    }

    @Test
    fun `a case being filed or filed is locked for data writes by the decision function, reads still work`() {
        val owner = user()
        val case = newCase(owner)
        val auth = bearer(owner)
        for (locked in listOf(CaseStatus.FILING, CaseStatus.FILED, CaseStatus.CLOSED)) {
            setStatus(case.id, locked)
            putAnswer(case.id, auth)
                .andExpect { status { isForbidden() } }
                .andExpect { jsonPath("$.code") { value("case_locked") } }
            putDetails(case.id, auth).andExpect { status { isForbidden() } }
            statusOf(case.id) shouldBe locked.wire
        }
        version(case.id) shouldBe case.version
    }

    @Test
    fun `a stale If-Match is 409 case_changed and a matching one leaves the version alone`() {
        val owner = user()
        val case = completeCase(owner)
        val auth = bearer(owner)
        transition(case.id, auth, "ready_for_review", case.version - 1)
            .andExpect { status { isConflict() } }
            .andExpect { jsonPath("$.code") { value("case_changed") } }
        statusOf(case.id) shouldBe "in_progress"
        transition(case.id, auth, "ready_for_review", case.version).andExpect { status { isOk() } }
        version(case.id) shouldBe case.version
    }

    @Test
    fun `an unknown status is 400 and the same status is illegal`() {
        val owner = user()
        val case = newCase(owner)
        transition(case.id, bearer(owner), "finished")
            .andExpect { status { isBadRequest() } }
            .andExpect { jsonPath("$.code") { value("unknown_status") } }
        transition(case.id, bearer(owner), "in_progress")
            .andExpect { status { isConflict() } }
            .andExpect { jsonPath("$.detail") { value(org.hamcrest.Matchers.containsString("from=in_progress to=in_progress")) } }
    }
}
