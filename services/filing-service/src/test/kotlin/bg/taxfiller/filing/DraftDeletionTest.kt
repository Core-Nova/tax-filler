package bg.taxfiller.filing

import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.NewRequestItem
import bg.taxfiller.filing.repository.CorrectionRepository
import bg.taxfiller.filing.repository.DocumentRequestRepository
import bg.taxfiller.security.Scopes
import io.kotest.assertions.withClue
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import java.time.Instant
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors

/** What the deletion tests share: the call and what is left afterwards. */
abstract class DraftDeletionTestBase : StatusTestBase() {
    protected fun deleteCase(
        caseId: UUID,
        auth: String,
        ifMatch: String? = null,
    ): ResultActionsDsl =
        mvc.delete("/v1/cases/$caseId") {
            header("Authorization", auth)
            ifMatch?.let { header("If-Match", it) }
        }

    protected fun exists(caseId: UUID): Boolean = cases.find(caseId) != null

    protected fun rows(
        table: String,
        caseId: UUID,
    ): Int =
        jdbc
            .sql("select count(*) from $table where case_id = ?")
            .param(caseId)
            .query(Int::class.java)
            .single()
}

/** V49: the taxpayer in person deletes one draft with everything on it, once, announced by `case.deleted`. */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false", "taxfiller.filing.flags.enabled=privacy.draft_delete"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class DraftDeletionTest : DraftDeletionTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = registerDatabase(registry)
    }

    @Autowired lateinit var requests: DocumentRequestRepository

    @Autowired lateinit var corrections: CorrectionRepository

    private fun decisions(caseId: UUID): List<String> =
        jdbc
            .sql(
                "select (payload->>'permission') || ' ' || (payload->>'result') from outbox_event where subject = 'audit.decision.v1' " +
                    "and payload->>'resourceId' = ? and payload->>'resourceType' = 'case.deletion'",
            ).param(caseId.toString())
            .query(String::class.java)
            .list()

    @Test
    fun `the owner deletes a draft with its answers, details, history and open requests, and other returns stay`() {
        val owner = user()
        val case = newCase(owner)
        val other = newCase(user())
        putAnswer(case.id, bearer(owner)).andExpect { status { isOk() } }
        putDetails(case.id, bearer(owner)).andExpect { status { isOk() } }
        requests.create(case.id, UUID.randomUUID(), listOf(NewRequestItem("donation", null)), Instant.parse("2027-01-10T08:00:00Z"))
        val tables = listOf("answer", "taxpayer_details", "case_history", "document_request")
        tables.forEach { withClue(it) { (rows(it, case.id) > 0) shouldBe true } }

        deleteCase(case.id, bearer(owner), "\"${version(case.id)}\"").andExpect { status { isNoContent() } }

        exists(case.id) shouldBe false
        exists(other.id) shouldBe true
        tables.forEach { withClue(it) { rows(it, case.id) shouldBe 0 } }
        val event = outbox("case.deleted", case.id).single()
        event.fieldNames().asSequence().toList() shouldContainExactlyInAnyOrder listOf("eventId", "occurredAt", "caseId", "taxYear")
        decisions(case.id) shouldBe listOf("case.manage allow")
        mvc.get("/v1/cases/${case.id}") { header("Authorization", bearer(owner)) }.andExpect { status { isNotFound() } }
    }

    @Test
    fun `deleting again finds nothing and announces nothing, and the year can be started anew`() {
        val owner = user()
        val case = newCase(owner)
        deleteCase(case.id, bearer(owner)).andExpect { status { isNoContent() } }
        deleteCase(case.id, bearer(owner)).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("case_not_found") }
        }
        outbox("case.deleted", case.id) shouldHaveSize 1
        (newCase(owner).id == case.id) shouldBe false
    }

    @Test
    fun `a return that is neither approved nor on its way to the tax office can be deleted`() {
        val open =
            listOf(
                CaseStatus.IN_PROGRESS,
                CaseStatus.READY_FOR_REVIEW,
                CaseStatus.PREPARED,
                CaseStatus.AWAITING_CLIENT_APPROVAL,
                CaseStatus.ABANDONED,
            )
        open.forEach { status ->
            val owner = user()
            val case = newCase(owner)
            setStatus(case.id, status)
            withClue(status) {
                deleteCase(case.id, bearer(owner)).andExpect { status { isNoContent() } }
                exists(case.id) shouldBe false
            }
        }
    }

    @Test
    fun `an approved, filing, filed, correcting or closed return is refused and stays`() {
        val refused =
            listOf(CaseStatus.APPROVED, CaseStatus.FILING, CaseStatus.FILED, CaseStatus.CORRECTING, CaseStatus.CLOSED)
        refused.forEach { state ->
            val owner = user()
            val case = newCase(owner)
            setStatus(case.id, state)
            withClue(state) {
                deleteCase(case.id, bearer(owner)).andExpect {
                    status { isConflict() }
                    jsonPath("$.code") { value("case_not_deletable") }
                    jsonPath("$.detail") { value("status=${state.wire}") }
                }
                exists(case.id) shouldBe true
                outbox("case.deleted", case.id).shouldBeEmpty()
            }
        }
    }

    @Test
    fun `nobody but the owner in person deletes it, and another person gets the answer of an unknown return`() {
        val owner = user()
        val case = newCase(owner)
        val scopes = arrayOf(Scopes.CASE_READ, Scopes.CASE_WRITE, Scopes.DOCUMENTS_WRITE, Scopes.FILING_PREPARE)
        deleteCase(case.id, delegated(owner, accountant(), *scopes)).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("owner_in_person_required") }
        }
        listOf(case.id, UUID.randomUUID()).forEach { id ->
            deleteCase(id, bearer(user())).andExpect {
                status { isNotFound() }
                jsonPath("$.code") { value("case_not_found") }
            }
        }
        mvc.delete("/v1/cases/${case.id}").andExpect { status { isUnauthorized() } }
        exists(case.id) shouldBe true
        outbox("case.deleted", case.id).shouldBeEmpty()
    }

    @Test
    fun `a stale or unreadable version is refused and leaves no allowed decision behind`() {
        val owner = user()
        val case = newCase(owner)
        val read = version(case.id)
        putAnswer(case.id, bearer(owner)).andExpect { status { isOk() } }
        listOf("\"$read\"", "abc").forEach { stale ->
            deleteCase(case.id, bearer(owner), stale).andExpect {
                status { isConflict() }
                jsonPath("$.code") { value("case_changed") }
            }
        }
        exists(case.id) shouldBe true
        decisions(case.id).shouldBeEmpty()
    }

    @Test
    fun `a return a workspace holds is refused`() {
        val owner = user()
        val case = newCase(owner)
        jdbc.sql("update tax_case set workspace_id = ? where id = ?").params(UUID.randomUUID(), case.id).update()
        deleteCase(case.id, bearer(owner)).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("case_held_by_workspace") }
        }
        exists(case.id) shouldBe true
    }

    @Test
    fun `an open correction is deleted alone, the filed return stays`() {
        val owner = user()
        val filed = newCase(owner)
        setStatus(filed.id, CaseStatus.FILED)
        val correction = corrections.insert(cases.find(filed.id)!!)!!
        deleteCase(correction, bearer(owner)).andExpect { status { isNoContent() } }
        exists(correction) shouldBe false
        exists(filed.id) shouldBe true
    }

    @Test
    fun `of two deletions at once one deletes and one finds nothing`() {
        val owner = user()
        val case = newCase(owner)
        val auth = bearer(owner)
        val pool = Executors.newFixedThreadPool(2)
        val codes =
            try {
                pool
                    .invokeAll(
                        List(2) {
                            Callable {
                                deleteCase(case.id, auth).andReturn().response.status
                            }
                        },
                    ).map { it.get() }
            } finally {
                pool.shutdown()
            }
        codes shouldContainExactlyInAnyOrder listOf(204, 404)
        outbox("case.deleted", case.id) shouldHaveSize 1
    }
}

/** V49: with the flag off (the default) the route does not exist for anybody. */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class DraftDeletionOffTest : DraftDeletionTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = registerDatabase(registry)
    }

    @Test
    fun `the owner gets 404 and the return stays`() {
        val owner = user()
        val case = newCase(owner)
        deleteCase(case.id, bearer(owner)).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("not_found") }
        }
        exists(case.id) shouldBe true
    }
}
