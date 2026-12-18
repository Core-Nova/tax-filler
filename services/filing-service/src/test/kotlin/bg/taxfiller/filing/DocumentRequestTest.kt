package bg.taxfiller.filing

import bg.taxfiller.filing.model.HistoryKind
import bg.taxfiller.filing.service.ProposalIntake
import bg.taxfiller.security.Scopes
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldHaveSize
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
import java.util.UUID

/**
 * N12: an accountant acting for the client asks for documents; the client and the accountant see the list, the client
 * says "I don't have this", the requester cancels, and a document of a requested kind marks the item received.
 */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class DocumentRequestTest : StatusTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Autowired lateinit var intake: ProposalIntake

    private val preparer = arrayOf(Scopes.CASE_READ, Scopes.CASE_WRITE, Scopes.DOCUMENTS_WRITE, Scopes.FILING_PREPARE)

    private fun ask(
        caseId: UUID,
        auth: String,
        body: String = """{"items":[{"docType":"sb_45_1","note":"From the second employer"},{"docType":"donation"}]}""",
    ): ResultActionsDsl =
        mvc.post("/v1/cases/$caseId/document-requests") {
            header("Authorization", auth)
            contentType = MediaType.APPLICATION_JSON
            content = body
        }

    private fun created(
        caseId: UUID,
        auth: String,
    ): JsonNode =
        json.readTree(
            ask(caseId, auth)
                .andExpect { status { isCreated() } }
                .andReturn()
                .response.contentAsString,
        )

    private fun dismiss(
        caseId: UUID,
        request: JsonNode,
        index: Int,
        auth: String,
        reason: String = "dont_have",
    ): ResultActionsDsl =
        mvc.post("/v1/cases/$caseId/document-requests/${request["id"].asText()}/items/${request["items"][index]["id"].asText()}/dismiss") {
            header("Authorization", auth)
            contentType = MediaType.APPLICATION_JSON
            content = """{"reason":"$reason"}"""
        }

    private fun cancel(
        caseId: UUID,
        request: JsonNode,
        auth: String,
    ): ResultActionsDsl = mvc.post("/v1/cases/$caseId/document-requests/${request["id"].asText()}/cancel") { header("Authorization", auth) }

    private fun list(
        caseId: UUID,
        auth: String,
    ): ResultActionsDsl = mvc.get("/v1/cases/$caseId/document-requests") { header("Authorization", auth) }

    private fun historyKinds(caseId: UUID): List<Pair<String, String>> =
        jdbc
            .sql("select kind, actor_id::text from case_history where case_id = ? order by seq")
            .param(caseId)
            .query { rs, _ -> rs.getString(1) to rs.getString(2) }
            .list()

    @Test
    fun `the accountant asks, both see the list, and the note is sealed in the database`() {
        val owner = user()
        val accountant = accountant()
        val case = newCase(owner)
        val auth = delegated(owner, accountant, *preparer)
        val request = created(case.id, auth)
        request["status"].asText() shouldBe "open"
        request["requestedBy"].asText() shouldBe accountant
        request["items"].map { it["docType"].asText() } shouldBe listOf("sb_45_1", "donation")
        request["items"][0]["status"].asText() shouldBe "requested"

        list(case.id, bearer(owner))
            .andExpect { status { isOk() } }
            .andExpect { jsonPath("$.requests[0].items[0].note") { value("From the second employer") } }
        list(case.id, delegated(owner, accountant, Scopes.CASE_READ)).andExpect { status { isOk() } }
        val sealed = jdbc.sql("select note_enc from document_request_item where note_enc is not null").query(String::class.java).list()
        sealed.none { it.contains("second employer") } shouldBe true
        historyKinds(case.id).last() shouldBe (HistoryKind.DOCUMENT_REQUESTED.wire to accountant)
        cases.find(case.id)!!.version shouldBe case.version
    }

    @Test
    fun `the client cannot ask, a delegate needs filing prepare and a granted year, a stranger sees nothing`() {
        val owner = user()
        val case = newCase(owner)
        ask(case.id, bearer(owner))
            .andExpect { status { isForbidden() } }
            .andExpect { jsonPath("$.code") { value("delegate_required") } }
        ask(case.id, delegated(owner, accountant(), Scopes.CASE_READ, Scopes.CASE_WRITE))
            .andExpect { status { isForbidden() } }
            .andExpect { jsonPath("$.code") { value("permission_missing") } }
        val otherYear = "Bearer ${tokens.delegated(owner, accountant(), preparer.toSet(), setOf(2025))}"
        ask(case.id, otherYear)
            .andExpect { status { isForbidden() } }
            .andExpect { jsonPath("$.code") { value("grant_year_mismatch") } }
        list(case.id, bearer(user())).andExpect { status { isNotFound() } }
    }

    @Test
    fun `items are checked - known kinds only, 1 to 20 items, a short note`() {
        val owner = user()
        val case = newCase(owner)
        val auth = delegated(owner, accountant(), *preparer)
        ask(case.id, auth, """{"items":[{"docType":"no_such_kind"}]}""")
            .andExpect { status { isBadRequest() } }
            .andExpect { jsonPath("$.code") { value("unknown_document_type") } }
        ask(case.id, auth, """{"items":[]}""").andExpect { jsonPath("$.code") { value("validation_failed") } }
        val many = (1..21).joinToString(",") { """{"docType":"other"}""" }
        ask(case.id, auth, """{"items":[$many]}""").andExpect { status { isBadRequest() } }
        ask(case.id, auth, """{"items":[{"docType":"other","note":"${"x".repeat(201)}"}]}""")
            .andExpect { jsonPath("$.detail") { value("items[0].note") } }
    }

    @Test
    fun `a scanned or typed document of a requested kind marks the item received and the last one completes the request`() {
        val owner = user()
        val accountant = accountant()
        val case = newCase(owner)
        val request = created(case.id, delegated(owner, accountant, *preparer))

        val scan = UUID.randomUUID()
        intake.handle("document.extracted", extractedEvent(case, scan))
        val confirmed = """{"employer_eik":"${synthetic.eik()}","taxable_income":"100.00"}"""
        confirm(bearer(owner), case.id, scan, confirmed).andExpect { status { isOk() } }
        list(case.id, bearer(owner))
            .andExpect { jsonPath("$.requests[0].items[0].status") { value("received") } }
            .andExpect { jsonPath("$.requests[0].items[0].receivedDocumentId") { value(scan.toString()) } }
            .andExpect { jsonPath("$.requests[0].status") { value("open") } }

        manual(bearer(owner), case.id, UUID.randomUUID(), "donation", """{"recipient_class":"low","amount":"10.00"}""")
            .andExpect { status { isOk() } }
        list(case.id, bearer(owner))
            .andExpect { jsonPath("$.requests[0].items[1].status") { value("received") } }
            .andExpect { jsonPath("$.requests[0].status") { value("complete") } }
        request["id"].asText() shouldBe
            json.readTree(list(case.id, bearer(owner)).andReturn().response.contentAsString)["requests"][0]["id"].asText()
    }

    @Test
    fun `only the client in person says they don't have an item, with a known reason`() {
        val owner = user()
        val accountant = accountant()
        val case = newCase(owner)
        val auth = delegated(owner, accountant, *preparer)
        val request = created(case.id, auth)

        dismiss(case.id, request, 1, auth)
            .andExpect { status { isForbidden() } }
            .andExpect { jsonPath("$.code") { value("owner_in_person_required") } }
        dismiss(case.id, request, 1, bearer(owner), "because").andExpect { status { isBadRequest() } }
        dismiss(case.id, request, 1, bearer(owner))
            .andExpect { status { isOk() } }
            .andExpect { jsonPath("$.items[1].status") { value("dismissed") } }
            .andExpect { jsonPath("$.items[1].dismissReason") { value("dont_have") } }
            .andExpect { jsonPath("$.status") { value("open") } }
        dismiss(case.id, request, 1, bearer(owner))
            .andExpect { status { isConflict() } }
            .andExpect { jsonPath("$.code") { value("request_item_not_open") } }
        dismiss(case.id, request, 0, bearer(owner), "not_applicable").andExpect { jsonPath("$.status") { value("complete") } }
        historyKinds(case.id).last() shouldBe (HistoryKind.DOCUMENT_REQUEST_ITEM_DISMISSED.wire to owner)
    }

    @Test
    fun `only the requester cancels an open request, and a cancelled request receives nothing`() {
        val owner = user()
        val accountant = accountant()
        val case = newCase(owner)
        val request = created(case.id, delegated(owner, accountant, *preparer))

        cancel(case.id, request, delegated(owner, accountant(), *preparer))
            .andExpect { status { isForbidden() } }
            .andExpect { jsonPath("$.code") { value("not_requester") } }
        cancel(case.id, request, bearer(owner)).andExpect { status { isForbidden() } }
        cancel(case.id, request, delegated(owner, accountant, *preparer))
            .andExpect { status { isOk() } }
            .andExpect { jsonPath("$.status") { value("cancelled") } }
        cancel(case.id, request, delegated(owner, accountant, *preparer))
            .andExpect { status { isConflict() } }
            .andExpect { jsonPath("$.code") { value("request_not_open") } }
        historyKinds(case.id).last() shouldBe (HistoryKind.DOCUMENT_REQUEST_CANCELLED.wire to accountant)

        manual(bearer(owner), case.id, UUID.randomUUID(), "donation", """{"recipient_class":"low","amount":"10.00"}""")
            .andExpect { status { isOk() } }
        list(case.id, bearer(owner)).andExpect { jsonPath("$.requests[0].items[1].status") { value("requested") } }
    }

    @Test
    fun `each new request announces documents requested once with ids and the count, the client's steps announce nothing`() {
        val owner = user()
        val accountant = accountant()
        val case = newCase(owner)
        val auth = delegated(owner, accountant, *preparer)
        ask(case.id, bearer(owner)).andExpect { status { isForbidden() } }
        outbox("case.documents_requested", case.id) shouldHaveSize 0

        val request = created(case.id, auth)
        val event = outbox("case.documents_requested", case.id).single()
        event["requestId"].asText() shouldBe request["id"].asText()
        event["taxpayerId"].asText() shouldBe owner
        event["actorId"].asText() shouldBe accountant
        event["itemCount"].asInt() shouldBe 2
        event["taxYear"].asInt() shouldBe case.taxYear
        event.fieldNames().asSequence().toSet() shouldBe
            setOf("eventId", "occurredAt", "caseId", "taxYear", "taxpayerId", "requestId", "itemCount", "actorId")
        event.toString().contains("second employer") shouldBe false
        event.toString().contains("sb_45_1") shouldBe false

        dismiss(case.id, request, 1, bearer(owner)).andExpect { status { isOk() } }
        cancel(case.id, request, auth).andExpect { status { isOk() } }
        outbox("case.documents_requested", case.id) shouldHaveSize 1

        created(case.id, auth)
        outbox("case.documents_requested", case.id).map { it["requestId"].asText() }.toSet() shouldHaveSize 2
    }

    @Test
    fun `a request of another case is not found`() {
        val owner = user()
        val case = newCase(owner)
        val request = created(case.id, delegated(owner, accountant(), *preparer))
        val other = user()
        val otherCase = newCase(other)
        cancel(otherCase.id, request, delegated(other, accountant(), *preparer))
            .andExpect { status { isNotFound() } }
            .andExpect { jsonPath("$.code") { value("request_not_found") } }
    }
}
