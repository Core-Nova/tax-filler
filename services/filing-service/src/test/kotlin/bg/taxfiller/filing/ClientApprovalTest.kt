package bg.taxfiller.filing

import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.messaging.FutureEvents
import bg.taxfiller.messaging.RevokedGrantCache
import bg.taxfiller.security.Scopes
import io.kotest.assertions.withClue
import io.kotest.matchers.shouldBe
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
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * Client approval (PV11): the accountant sends a complete return to the client, only the client in person approves it
 * or sends it back with a note, and a change after that voids the approval (journey 13). Also: a revoked grant is
 * refused at once although its delegated token is still valid.
 */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class ClientApprovalTest : StatusTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Autowired lateinit var revoked: RevokedGrantCache

    private val preparerScopes = arrayOf(Scopes.CASE_READ, Scopes.CASE_WRITE, Scopes.FILING_PREPARE)

    private fun withNote(
        caseId: UUID,
        auth: String,
        to: String,
        note: String,
    ): ResultActionsDsl =
        mvc.post("/v1/cases/$caseId/transitions") {
            header("Authorization", auth)
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("to" to to, "note" to note))
        }

    /** A complete case in `ready_for_review`, and the token of an accountant who may prepare it. */
    private fun readyCase(owner: String): Pair<TaxCase, String> {
        val case = completeCase(owner)
        transition(case.id, bearer(owner), "ready_for_review").andExpect { status { isOk() } }
        return case to delegated(owner, accountant(), *preparerScopes)
    }

    @Test
    fun `the accountant sends a complete return to the client and the event names client and accountant`() {
        val owner = user()
        val accountant = accountant()
        val case = readyCase(owner).first
        val auth = delegated(owner, accountant, *preparerScopes)

        transition(case.id, auth, "awaiting_client_approval", case.version)
            .andExpect { status { isOk() } }
            .andExpect { jsonPath("$.status") { value("awaiting_client_approval") } }
            .andExpect { jsonPath("$.version") { value(case.version) } }
        val sent = outbox("case.awaiting_approval", case.id).single()
        sent["taxpayerId"].asText() shouldBe owner
        sent["actorId"].asText() shouldBe accountant
        sent["version"].asInt() shouldBe case.version
        outbox("case.status_changed", case.id).last()["to"].asText() shouldBe "awaiting_client_approval"
    }

    @Test
    fun `sending to the client needs filing prepare and a case that is ready or prepared`() {
        val owner = user()
        val case = readyCase(owner).first
        val writer = delegated(owner, accountant(), Scopes.CASE_READ, Scopes.CASE_WRITE)
        transition(case.id, writer, "awaiting_client_approval")
            .andExpect { status { isForbidden() } }
            .andExpect { jsonPath("$.code") { value("permission_missing") } }
        statusOf(case.id) shouldBe "ready_for_review"

        val open = completeCase(user())
        transition(open.id, bearer(open.taxpayerId.toString()), "awaiting_client_approval")
            .andExpect { status { isConflict() } }
            .andExpect { jsonPath("$.code") { value("illegal_transition") } }
    }

    @Test
    fun `only the client in person approves, and the approval is announced`() {
        val owner = user()
        val (case, accountantAuth) = readyCase(owner)
        transition(case.id, accountantAuth, "awaiting_client_approval").andExpect { status { isOk() } }

        transition(case.id, accountantAuth, "approved")
            .andExpect { status { isForbidden() } }
            .andExpect { jsonPath("$.code") { value("owner_in_person_required") } }
        transition(case.id, accountantAuth, "in_progress")
            .andExpect { status { isForbidden() } }
            .andExpect { jsonPath("$.code") { value("owner_in_person_required") } }
        statusOf(case.id) shouldBe "awaiting_client_approval"

        transition(case.id, bearer(owner), "approved", case.version)
            .andExpect { status { isOk() } }
            .andExpect { jsonPath("$.status") { value("approved") } }
        val approved = outbox("case.approved", case.id).single()
        approved["actorId"].asText() shouldBe owner
        approved["version"].asInt() shouldBe case.version
        transition(case.id, accountantAuth, "abandoned")
            .andExpect { jsonPath("$.code") { value("owner_in_person_required") } }
    }

    @Test
    fun `the client sends the return back with a note that the next status change clears`() {
        val owner = user()
        val (case, accountantAuth) = readyCase(owner)
        transition(case.id, accountantAuth, "awaiting_client_approval").andExpect { status { isOk() } }

        withNote(case.id, bearer(owner), "in_progress", "  Please add the second employer.  ")
            .andExpect { status { isOk() } }
            .andExpect { jsonPath("$.status") { value("in_progress") } }
            .andExpect { jsonPath("$.statusNote") { value("Please add the second employer.") } }
        mvc
            .get("/v1/cases/${case.id}") { header("Authorization", accountantAuth) }
            .andExpect { jsonPath("$.statusNote") { value("Please add the second employer.") } }
        outbox("case.status_changed", case.id).last()["to"].asText() shouldBe "in_progress"
        outbox("case.status_changed", case.id).none { it.has("note") || it.has("statusNote") } shouldBe true
        val stored =
            jdbc
                .sql("select status_note_enc from tax_case where id = ?")
                .param(case.id)
                .query(String::class.java)
                .single()
        stored.contains("second employer") shouldBe false

        transition(case.id, accountantAuth, "ready_for_review").andExpect { status { isOk() } }
        cases.find(case.id)!!.statusNote shouldBe null
    }

    @Test
    fun `a note goes only with a send back and is at most 500 characters`() {
        val owner = user()
        val (case, accountantAuth) = readyCase(owner)
        withNote(case.id, accountantAuth, "awaiting_client_approval", "see you")
            .andExpect { status { isBadRequest() } }
            .andExpect { jsonPath("$.code") { value("validation_failed") } }
        transition(case.id, accountantAuth, "awaiting_client_approval").andExpect { status { isOk() } }
        withNote(case.id, bearer(owner), "in_progress", "x".repeat(501))
            .andExpect { status { isBadRequest() } }
        statusOf(case.id) shouldBe "awaiting_client_approval"
    }

    @Test
    fun `a change to a case awaiting approval or approved drops it to in_progress and voids the approval`() {
        for (from in listOf(CaseStatus.AWAITING_CLIENT_APPROVAL, CaseStatus.APPROVED)) {
            val owner = user()
            val accountant = accountant()
            val case = newCase(owner)
            setStatus(case.id, from)
            putAnswer(case.id, delegated(owner, accountant, Scopes.CASE_WRITE)).andExpect { status { isOk() } }
            withClue(from.wire) {
                statusOf(case.id) shouldBe "in_progress"
                version(case.id) shouldBe case.version + 1
                val dropped = outbox("case.status_changed", case.id).single()
                dropped["from"].asText() shouldBe from.wire
                dropped["actorId"].asText() shouldBe accountant
            }
        }
    }

    @Test
    fun `PV15b a revocation of a newer schema version with unknown fields refuses the grant like any other`() {
        val owner = user()
        val case = newCase(owner)
        val grant = "g-" + UUID.randomUUID()
        val auth = "Bearer ${tokens.delegatedUnder(grant, owner, accountant(), setOf(Scopes.CASE_READ))}"
        mvc.get("/v1/cases/${case.id}") { header("Authorization", auth) }.andExpect { status { isOk() } }

        // what RevokedGrantFeed hands the cache for each message
        val now = Instant.now() // test-quality: allow-clock a revoked grant stays revoked until expiry, judged by the real clock
        val payload = """{"grantId":"$grant","occurredAt":"$now","expiresAt":"${now.plus(Duration.ofDays(30))}","reason":"revoked"}"""
        revoked.recordEvent(FutureEvents.newer("identity.grant.revoked.v1", payload)) shouldBe true
        mvc
            .get("/v1/cases/${case.id}") { header("Authorization", auth) }
            .andExpect { status { isForbidden() } }
            .andExpect { jsonPath("$.code") { value("grant_expired") } }
    }

    @Test
    fun `a revoked grant is refused with grant_expired while its token is still valid`() {
        val owner = user()
        val case = newCase(owner)
        val grant = "g-" + UUID.randomUUID()
        val auth = "Bearer ${tokens.delegatedUnder(grant, owner, accountant(), setOf(Scopes.CASE_READ))}"
        mvc.get("/v1/cases/${case.id}") { header("Authorization", auth) }.andExpect { status { isOk() } }

        // test-quality: allow-clock a revoked grant stays revoked until expiry, judged by the real clock
        revoked.record(grant, Instant.now(), Instant.now().plus(Duration.ofDays(30)))
        mvc
            .get("/v1/cases/${case.id}") { header("Authorization", auth) }
            .andExpect { status { isForbidden() } }
            .andExpect { jsonPath("$.code") { value("grant_expired") } }
        mvc
            .get("/v1/cases/${case.id}") { header("Authorization", bearer(owner)) }
            .andExpect { status { isOk() } }
    }
}
