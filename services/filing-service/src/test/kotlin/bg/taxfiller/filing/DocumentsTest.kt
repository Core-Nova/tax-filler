package bg.taxfiller.filing

import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.service.ProposalIntake
import bg.taxfiller.jurisdictions.bg.testing.Synthetic
import bg.taxfiller.messaging.Bus
import bg.taxfiller.messaging.FutureEvents
import bg.taxfiller.messaging.JdbcIdempotencyStore
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.TestTokens
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import io.nats.client.impl.Headers
import io.nats.client.impl.NatsMessage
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
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.util.UUID
import javax.sql.DataSource

private fun registerDatabase(registry: DynamicPropertyRegistry) {
    registry.add("spring.datasource.url") { FilingTestDatabase.url }
    registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
}

abstract class DocumentsTestBase {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var cases: CaseRepository

    protected val synthetic = Synthetic(7)

    protected fun user() = UUID.randomUUID().toString()

    protected fun bearer(userId: String) = "Bearer ${tokens.user(userId)}"

    protected fun delegated(
        client: String,
        accountant: String,
        vararg scopes: String,
    ) = "Bearer ${tokens.delegated(client, accountant, scopes.toSet(), setOf(2026))}"

    protected fun newCase(owner: String): TaxCase = cases.findOrCreate(UUID.fromString(owner), BG_2026)

    protected fun extractedEvent(
        case: TaxCase,
        documentId: UUID,
        docType: String = "sb_45_1",
        owner: String = case.taxpayerId.toString(),
        fields: List<Map<String, Any?>> =
            listOf(
                mapOf(
                    "key" to "employer_eik",
                    "type" to "eik",
                    "value" to synthetic.eik(),
                    "confidence" to 0.97,
                    "page" to 1,
                    "bbox" to listOf(0.1, 0.2, 0.3, 0.05),
                ),
                mapOf(
                    "key" to "taxable_income",
                    "type" to "money",
                    "value" to "12345.60",
                    "confidence" to 0.62,
                    "page" to 1,
                    "bbox" to listOf(0.1, 0.4, 0.3, 0.05),
                ),
            ),
    ): ByteArray =
        json.writeValueAsBytes(
            mapOf(
                "documentId" to documentId.toString(),
                "ownerId" to owner,
                "caseId" to case.id.toString(),
                "taxYear" to case.taxYear,
                "actorId" to owner,
                "status" to "needs_review",
                "docType" to docType,
                "layout" to "generic",
                "templateVersion" to 1,
                "templateSetVersion" to "set-${UUID.randomUUID()}",
                "pageCount" to 1,
                "missingRequired" to listOf("employee_egn"),
                "fields" to fields,
            ),
        )

    protected fun confirm(
        auth: String,
        caseId: UUID,
        documentId: UUID,
        fields: String,
        ifMatch: Int? = null,
    ): ResultActionsDsl =
        mvc.post("/v1/cases/$caseId/proposals/$documentId/confirm") {
            header("Authorization", auth)
            ifMatch?.let { header("If-Match", "\"$it\"") }
            contentType = MediaType.APPLICATION_JSON
            content = """{"fields":$fields}"""
        }

    protected fun manual(
        auth: String,
        caseId: UUID,
        documentId: UUID,
        docType: String?,
        fields: String,
    ): ResultActionsDsl =
        mvc.post("/v1/cases/$caseId/documents/$documentId/manual") {
            header("Authorization", auth)
            contentType = MediaType.APPLICATION_JSON
            content = """{"docType":${docType?.let { "\"$it\"" }},"fields":$fields}"""
        }

    protected fun proposalStatus(documentId: UUID): String? =
        jdbc
            .sql("select status from proposal where document_id = ?")
            .param(documentId)
            .query(String::class.java)
            .optional()
            .orElse(null)

    protected fun version(caseId: UUID) = cases.find(caseId)!!.version

    protected fun itemCount(caseId: UUID) =
        jdbc
            .sql("select count(*) from item where case_id = ?")
            .param(caseId)
            .query(Int::class.java)
            .single()
}

@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class DocumentsTest : DocumentsTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = registerDatabase(registry)
    }

    @Autowired lateinit var intake: ProposalIntake

    @Autowired lateinit var engine: FakeEngine

    @Autowired lateinit var dataSource: DataSource

    @Test
    fun `required documents come from the engine with the case answers and the callers token`() {
        val owner = user()
        val case = newCase(owner)
        cases.saveAnswer(case.id, "Q1", "a", UUID.fromString(owner), null)
        val auth = bearer(owner)
        mvc.get("/v1/cases/${case.id}/documents/required") { header("Authorization", auth) }.andExpect {
            status { isOk() }
            jsonPath("$.documents[0].docType") { value("sb_45_1") }
            jsonPath("$.documents[0].count") { value(2) }
        }
        (engine.tokensSeen.last() == auth.removePrefix("Bearer ")) shouldBe true
        // a stranger gets 404; a delegate without documents:read gets 403 permission_missing
        mvc.get("/v1/cases/${case.id}/documents/required") { header("Authorization", bearer(user())) }.andExpect { status { isNotFound() } }
        val accountant = user()
        mvc
            .get("/v1/cases/${case.id}/documents/required") {
                header("Authorization", delegated(owner, accountant, Scopes.CASE_READ))
            }.andExpect { status { isForbidden() } }
        mvc
            .get("/v1/cases/${case.id}/documents/required") {
                header("Authorization", delegated(owner, accountant, Scopes.DOCUMENTS_READ))
            }.andExpect { status { isOk() } }
    }

    @Test
    fun `an extracted event for the owners case becomes a pending proposal`() {
        val owner = user()
        val case = newCase(owner)
        val doc = UUID.randomUUID()
        intake.handle("document.extracted", extractedEvent(case, doc))
        proposalStatus(doc) shouldBe "pending"
        itemCount(case.id) shouldBe 0
    }

    @Test
    fun `PV15b extracted and failed events of a newer schema version with unknown fields are taken like any other`() {
        val owner = user()
        val case = newCase(owner)
        val doc = UUID.randomUUID()
        intake.handle("document.extracted", FutureEvents.newer("document.extracted", String(extractedEvent(case, doc))))
        proposalStatus(doc) shouldBe "pending"

        val failedDoc = UUID.randomUUID()
        val failed =
            json.writeValueAsString(
                mapOf(
                    "documentId" to failedDoc,
                    "ownerId" to owner,
                    "caseId" to case.id,
                    "taxYear" to 2026,
                    "status" to "unknown",
                    "reason" to "unreadable",
                ),
            )
        intake.handle("document.failed", FutureEvents.newer("document.failed", failed))
        proposalStatus(failedDoc) shouldBe "failed"
    }

    @Test
    fun `events for an unknown case or another owner are dropped`() {
        val case = newCase(user())
        val other = UUID.randomUUID()
        intake.handle("document.extracted", extractedEvent(case, other, owner = user()))
        proposalStatus(other) shouldBe null

        val ghost = case.copy(id = UUID.randomUUID())
        val ghostDoc = UUID.randomUUID()
        intake.handle("document.extracted", extractedEvent(ghost, ghostDoc))
        proposalStatus(ghostDoc) shouldBe null

        val wrongYear = UUID.randomUUID()
        intake.handle("document.extracted", extractedEvent(case.copy(taxYear = 2025), wrongYear))
        proposalStatus(wrongYear) shouldBe null

        intake.handle("document.extracted", "not json".toByteArray())
    }

    @Test
    fun `a failed event stores the reason and never replaces a confirmed proposal`() {
        val owner = user()
        val case = newCase(owner)
        val doc = UUID.randomUUID()
        val failed = { reason: String ->
            json.writeValueAsBytes(
                mapOf(
                    "documentId" to doc,
                    "ownerId" to owner,
                    "caseId" to case.id,
                    "taxYear" to 2026,
                    "actorId" to owner,
                    "status" to "unknown",
                    "reason" to reason,
                ),
            )
        }
        intake.handle("document.failed", failed("unknown_document"))
        proposalStatus(doc) shouldBe "failed"
        mvc.get("/v1/cases/${case.id}/proposals/$doc") { header("Authorization", bearer(owner)) }.andExpect {
            jsonPath("$.status") { value("failed") }
            jsonPath("$.reason") { value("unknown_document") }
        }

        val confirmedDoc = UUID.randomUUID()
        intake.handle("document.extracted", extractedEvent(case, confirmedDoc))
        confirm(bearer(owner), case.id, confirmedDoc, """{"employer_eik":"${synthetic.eik()}","taxable_income":"10.00"}""").andExpect {
            status { isOk() }
        }
        intake.handle("document.extracted", extractedEvent(case, confirmedDoc))
        intake.handle(
            "document.failed",
            json.writeValueAsBytes(
                mapOf(
                    "documentId" to confirmedDoc,
                    "ownerId" to owner,
                    "caseId" to case.id,
                    "taxYear" to 2026,
                    "reason" to "x",
                ),
            ),
        )
        proposalStatus(confirmedDoc) shouldBe "confirmed"
    }

    @Test
    fun `a proposal is returned with labels, confidence and the fields the scan missed`() {
        val owner = user()
        val case = newCase(owner)
        val doc = UUID.randomUUID()
        intake.handle("document.extracted", extractedEvent(case, doc))
        mvc.get("/v1/cases/${case.id}/proposals/$doc") { header("Authorization", bearer(owner)) }.andExpect {
            status { isOk() }
            jsonPath("$.docType") { value("sb_45_1") }
            jsonPath("$.status") { value("pending") }
            jsonPath("$.fields[0].key") { value("employer_eik") }
            jsonPath("$.fields[0].label.en") { value("en employer_eik") }
            jsonPath("$.fields[0].confidence") { value(0.97) }
            jsonPath("$.fields[0].page") { value(1) }
            jsonPath("$.fields[0].bbox.length()") { value(4) }
            jsonPath("$.fields[1].confidence") { value(0.62) }
            jsonPath("$.fields[2].key") { value("employee_egn") }
            jsonPath("$.fields[2].confidence") { value(0.0) }
            jsonPath("$.fields[2].value") { doesNotExist() }
        }
        mvc.get("/v1/cases/${case.id}/proposals/$doc") { header("Authorization", bearer(user())) }.andExpect { status { isNotFound() } }
        mvc
            .get(
                "/v1/cases/${case.id}/proposals/${UUID.randomUUID()}",
            ) { header("Authorization", bearer(owner)) }
            .andExpect { status { isNotFound() } }
    }

    private fun yearField(value: Any?) = mapOf("key" to "tax_year", "type" to "year", "value" to value, "confidence" to 0.95, "page" to 1)

    private fun warningsOf(
        owner: String,
        caseId: UUID,
        doc: UUID,
    ): JsonNode =
        json.readTree(
            mvc
                .get("/v1/cases/$caseId/proposals/$doc") { header("Authorization", bearer(owner)) }
                .andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsString,
        )["warnings"]

    @Test
    fun `a document from another year keeps its proposal and carries a year_mismatch warning`() {
        val owner = user()
        val case = newCase(owner)
        val doc = UUID.randomUUID()
        intake.handle("document.extracted", extractedEvent(case, doc, fields = listOf(yearField(2025))))
        val w = warningsOf(owner, case.id, doc)
        w.size() shouldBe 1
        w[0]["code"].asText() shouldBe "year_mismatch"
        w[0]["documentYear"].asInt() shouldBe 2025
        w[0]["caseYear"].asInt() shouldBe 2026
        proposalStatus(doc) shouldBe "pending"
        // the client asks the user first; confirming still works
        val eik = synthetic.eik()
        confirm(bearer(owner), case.id, doc, """{"employer_eik":"$eik","taxable_income":"12345.6","tax_year":2025}""", version(case.id))
            .andExpect { status { isOk() } }
        proposalStatus(doc) shouldBe "confirmed"
    }

    @Test
    fun `the same year or no year field means no warnings`() {
        val owner = user()
        val case = newCase(owner)
        val same = UUID.randomUUID()
        intake.handle("document.extracted", extractedEvent(case, same, fields = listOf(yearField(2026))))
        warningsOf(owner, case.id, same).size() shouldBe 0
        val asText = UUID.randomUUID()
        intake.handle("document.extracted", extractedEvent(case, asText, fields = listOf(yearField("2026"))))
        warningsOf(owner, case.id, asText).size() shouldBe 0
        val missing = UUID.randomUUID()
        intake.handle("document.extracted", extractedEvent(case, missing))
        warningsOf(owner, case.id, missing).size() shouldBe 0
        val unreadable = UUID.randomUUID()
        intake.handle("document.extracted", extractedEvent(case, unreadable, fields = listOf(yearField(null))))
        warningsOf(owner, case.id, unreadable).size() shouldBe 0
    }

    @Test
    fun `confirming stores items from the document, bumps the version and closes the proposal`() {
        val owner = user()
        val case = newCase(owner)
        val doc = UUID.randomUUID()
        val eik = synthetic.eik()
        intake.handle("document.extracted", extractedEvent(case, doc))
        val before = version(case.id)
        confirm(bearer(owner), case.id, doc, """{"employer_eik":"$eik","taxable_income":"12345.6","tax_year":2026}""", before).andExpect {
            status { isOk() }
            jsonPath("$.case.version") { value(before + 1) }
            jsonPath("$.source") { value(doc.toString()) }
            jsonPath("$.items.length()") { value(3) }
        }
        proposalStatus(doc) shouldBe "confirmed"
        val rows =
            jdbc
                .sql("select field_key, value::text as v, source, confirmed_by::text as who from item where case_id = ? order by field_key")
                .param(case.id)
                .query { rs, _ -> listOf(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4)) }
                .list()
        rows.map { it[0] } shouldBe listOf("employer_eik", "tax_year", "taxable_income")
        rows.first { it[0] == "taxable_income" }[1] shouldBe "\"12345.60\""
        rows.all { it[2] == doc.toString() && it[3] == owner } shouldBe true
        // confirming twice is refused
        confirm(bearer(owner), case.id, doc, """{"employer_eik":"$eik","taxable_income":"1"}""").andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("proposal_already_confirmed") }
        }
    }

    @Test
    fun `a stale version is a conflict and stores nothing`() {
        val owner = user()
        val case = newCase(owner)
        val doc = UUID.randomUUID()
        intake.handle("document.extracted", extractedEvent(case, doc))
        confirm(
            bearer(owner),
            case.id,
            doc,
            """{"employer_eik":"${synthetic.eik()}","taxable_income":"1"}""",
            version(case.id) + 5,
        ).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("case_changed") }
        }
        itemCount(case.id) shouldBe 0
        proposalStatus(doc) shouldBe "pending"
    }

    @Test
    fun `values are validated by type and required fields must be present`() {
        val owner = user()
        val case = newCase(owner)
        val doc = UUID.randomUUID()
        intake.handle("document.extracted", extractedEvent(case, doc))
        val auth = bearer(owner)
        val eik = synthetic.eik()

        fun code(fields: String): JsonNode =
            json.readTree(
                confirm(auth, case.id, doc, fields)
                    .andExpect {
                        status { isBadRequest() }
                    }.andReturn()
                    .response.contentAsString,
            )

        code("""{"employer_eik":"$eik","taxable_income":"12,5"}""")["code"].asText() shouldBe "invalid_money"
        code("""{"employer_eik":"$eik","taxable_income":12.5}""")["code"].asText() shouldBe "invalid_money"
        code("""{"employer_eik":"123456789","taxable_income":"1.00"}""")["code"].asText() shouldBe "invalid_eik"
        code("""{"employer_eik":"$eik","taxable_income":"1.00","employee_egn":"1234567890"}""")["code"].asText() shouldBe "invalid_egn"
        code("""{"employer_eik":"$eik","taxable_income":"1.00","tax_year":"26"}""")["code"].asText() shouldBe "invalid_year"
        code("""{"employer_eik":"$eik","taxable_income":"1.00","surprise":"x"}""")["code"].asText() shouldBe "unknown_field"
        val missing = code("""{"employer_eik":"$eik","taxable_income":""}""")
        missing["code"].asText() shouldBe "required"
        missing["detail"].asText() shouldBe "taxable_income"
        itemCount(case.id) shouldBe 0
        // a valid EGN is accepted
        confirm(
            auth,
            case.id,
            doc,
            """{"employer_eik":"$eik","taxable_income":"1.00","employee_egn":"${synthetic.person().egn}"}""",
        ).andExpect {
            status { isOk() }
        }
    }

    @Test
    fun `a delegate needs documents and case write scopes to confirm`() {
        val client = user()
        val accountant = user()
        val case = newCase(client)
        val doc = UUID.randomUUID()
        intake.handle("document.extracted", extractedEvent(case, doc))
        val body = """{"employer_eik":"${synthetic.eik()}","taxable_income":"5"}"""
        confirm(delegated(client, accountant, Scopes.DOCUMENTS_READ, Scopes.DOCUMENTS_WRITE), case.id, doc, body).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("permission_missing") }
        }
        confirm(delegated(client, accountant, Scopes.CASE_WRITE), case.id, doc, body).andExpect { status { isForbidden() } }
        confirm(bearer(user()), case.id, doc, body).andExpect { status { isNotFound() } }
        confirm(
            delegated(client, accountant, Scopes.DOCUMENTS_WRITE, Scopes.CASE_WRITE),
            case.id,
            doc,
            body,
        ).andExpect { status { isOk() } }
        jdbc
            .sql("select distinct confirmed_by::text from item where case_id = ?")
            .param(case.id)
            .query(String::class.java)
            .single() shouldBe accountant
    }

    @Test
    fun `typed values become items with source typed, replace earlier ones and set a waiting proposal aside`() {
        val owner = user()
        val case = newCase(owner)
        val doc = UUID.randomUUID()
        intake.handle("document.extracted", extractedEvent(case, doc, docType = "other", fields = emptyList()))
        val auth = bearer(owner)
        val before = version(case.id)
        manual(
            auth,
            case.id,
            doc,
            "other",
            """{"description":"Rent receipt","amount":"300","paid_on":"2026-03-01","flag":true}""",
        ).andExpect {
            status { isOk() }
            jsonPath("$.source") { value("typed") }
            jsonPath("$.case.version") { value(before + 1) }
            jsonPath("$.items.length()") { value(4) }
        }
        proposalStatus(doc) shouldBe "discarded"
        manual(auth, case.id, doc, "other", """{"description":"Corrected"}""").andExpect { status { isOk() } }
        itemCount(case.id) shouldBe 1
        jdbc
            .sql("select source from item where case_id = ?")
            .param(case.id)
            .query(String::class.java)
            .single() shouldBe "typed"
    }

    @Test
    fun `typed values are validated, need a known document type and the right scopes`() {
        val owner = user()
        val case = newCase(owner)
        val auth = bearer(owner)
        val doc = UUID.randomUUID()
        manual(auth, case.id, doc, "nope", """{}""").andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("unknown_document_type") }
        }
        manual(auth, case.id, doc, null, """{}""").andExpect { status { isBadRequest() } }
        manual(
            auth,
            case.id,
            doc,
            "other",
            """{"description":"x","amount":"abc"}""",
        ).andExpect { jsonPath("$.code") { value("invalid_money") } }
        manual(auth, case.id, doc, "other", """{"description":"x","paid_on":"01.03.2026"}""").andExpect {
            jsonPath("$.code") { value("invalid_date") }
        }
        manual(
            auth,
            case.id,
            doc,
            "other",
            """{"description":"x","iban":"BG00XXXX"}""",
        ).andExpect { jsonPath("$.code") { value("invalid_iban") } }
        manual(
            auth,
            case.id,
            doc,
            "other",
            """{"description":"x","flag":"maybe"}""",
        ).andExpect { jsonPath("$.code") { value("invalid_checkbox") } }
        manual(auth, case.id, doc, "other", """{"amount":"1"}""").andExpect { jsonPath("$.code") { value("required") } }
        manual(bearer(user()), case.id, doc, "other", """{"description":"x"}""").andExpect { status { isNotFound() } }
        manual(delegated(owner, user(), Scopes.DOCUMENTS_WRITE), case.id, doc, "other", """{"description":"x"}""").andExpect {
            status { isForbidden() }
        }
        itemCount(case.id) shouldBe 0
        manual(auth, case.id, doc, "other", """{"description":"x","iban":"${synthetic.bulgarianIban()}"}""").andExpect { status { isOk() } }
    }

    @Test
    fun `the case documents list tells scanned from typed and carries status and year warnings`() {
        val owner = user()
        val case = newCase(owner)
        val auth = bearer(owner)
        val list = { mvc.get("/v1/cases/${case.id}/documents") { header("Authorization", auth) } }
        list().andExpect {
            status { isOk() }
            jsonPath("$.documents.length()") { value(0) }
        }
        val waiting = UUID.randomUUID()
        val confirmed = UUID.randomUUID()
        val typedOnly = UUID.randomUUID()
        val typedAfterScan = UUID.randomUUID()
        val failed = UUID.randomUUID()
        val oldYearFields =
            listOf(mapOf("key" to "tax_year", "type" to "number", "value" to 2022, "confidence" to 0.99, "page" to 1))
        intake.handle("document.extracted", extractedEvent(case, waiting, fields = oldYearFields))
        intake.handle("document.extracted", extractedEvent(case, confirmed))
        intake.handle("document.extracted", extractedEvent(case, typedAfterScan, docType = "other", fields = emptyList()))
        intake.handle(
            "document.failed",
            json.writeValueAsBytes(
                mapOf(
                    "documentId" to failed,
                    "ownerId" to owner,
                    "caseId" to case.id,
                    "taxYear" to 2026,
                    "actorId" to owner,
                    "status" to "unknown",
                    "reason" to "unknown_document",
                ),
            ),
        )
        confirm(auth, case.id, confirmed, """{"employer_eik":"${synthetic.eik()}","taxable_income":"1"}""").andExpect { status { isOk() } }
        manual(auth, case.id, typedOnly, "other", """{"description":"Rent receipt"}""").andExpect { status { isOk() } }
        manual(auth, case.id, typedAfterScan, "other", """{"description":"Typed"}""").andExpect { status { isOk() } }
        val text = list().andReturn().response.contentAsString
        val body = json.readTree(text)["documents"]
        body.size() shouldBe 5
        val by = body.associateBy { it["documentId"].asText() }
        by[waiting.toString()]!!.let {
            it["source"].asText() shouldBe "SCANNED"
            it["status"].asText() shouldBe "proposed"
            it["docType"].asText() shouldBe "sb_45_1"
            it["warnings"][0]["code"].asText() shouldBe "year_mismatch"
            it["warnings"][0]["documentYear"].asInt() shouldBe 2022
        }
        by[confirmed.toString()]!!.let {
            it["source"].asText() shouldBe "SCANNED"
            it["status"].asText() shouldBe "confirmed"
            it["warnings"].size() shouldBe 0
        }
        by[typedOnly.toString()]!!.let {
            it["source"].asText() shouldBe "TYPED"
            it["status"].asText() shouldBe "confirmed"
            it["docType"].asText() shouldBe "other"
        }
        by[typedAfterScan.toString()]!!["source"].asText() shouldBe "TYPED"
        by[failed.toString()]!!["status"].asText() shouldBe "failed"
        // no field values anywhere in the answer
        text.contains("Rent receipt") shouldBe false
    }

    @Test
    fun `several donations are typed, a choice outside the options is refused, and each is listed`() {
        val owner = user()
        val case = newCase(owner)
        val auth = bearer(owner)
        manual(auth, case.id, UUID.randomUUID(), "donation", """{"recipient_name":"Red Cross","recipient_class":"mid","amount":"120.50"}""")
            .andExpect { status { isOk() } }
        manual(
            auth,
            case.id,
            UUID.randomUUID(),
            "donation",
            """{"recipient_class":"high","amount":"300"}""",
        ).andExpect { status { isOk() } }
        manual(auth, case.id, UUID.randomUUID(), "donation", """{"recipient_class":"huge","amount":"1.00"}""").andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("invalid_choice") }
            jsonPath("$.detail") { value("recipient_class") }
        }
        manual(auth, case.id, UUID.randomUUID(), "donation", """{"amount":"1.00"}""").andExpect {
            jsonPath("$.code") { value("required") }
        }
        val list =
            mvc
                .get("/v1/cases/${case.id}/documents") { header("Authorization", auth) }
                .andReturn()
                .response.contentAsString
        json.readTree(list)["documents"].count { it["docType"].asText() == "donation" } shouldBe 2
    }

    @Test
    fun `a document is named by the label field of its type, in the list only`() {
        val owner = user()
        val case = newCase(owner)
        val auth = bearer(owner)
        cases.saveAnswer(case.id, "Q1", "a", UUID.fromString(owner), null)
        val named = UUID.randomUUID()
        val unnamed = UUID.randomUUID()
        manual(
            auth,
            case.id,
            named,
            "sb_45_1",
            """{"employer_name":"Acme Ltd","taxable_income":"100.00","employer_eik":"${synthetic.eik()}"}""",
        ).andExpect { status { isOk() } }
        manual(auth, case.id, unnamed, "sb_45_1", """{"taxable_income":"50.00","employer_eik":"${synthetic.eik()}"}""")
            .andExpect { status { isOk() } }
        val text =
            mvc
                .get("/v1/cases/${case.id}/documents") { header("Authorization", auth) }
                .andReturn()
                .response.contentAsString
        val by = json.readTree(text)["documents"].associateBy { it["documentId"].asText() }
        by[named.toString()]!!["label"].asText() shouldBe "Acme Ltd"
        by[unnamed.toString()]!!.has("label") shouldBe false
        text.contains("100.00") shouldBe false
    }

    @Test
    fun `stored values of a document can be read back by the owner and by nobody else`() {
        val owner = user()
        val case = newCase(owner)
        val auth = bearer(owner)
        val doc = UUID.randomUUID()
        manual(auth, case.id, doc, "donation", """{"recipient_name":"Red Cross","recipient_class":"low","amount":"10.00"}""")
            .andExpect { status { isOk() } }
        mvc.get("/v1/cases/${case.id}/documents/$doc/values") { header("Authorization", auth) }.andExpect {
            status { isOk() }
            header { string("Cache-Control", "no-store") }
            jsonPath("$.docType") { value("donation") }
            jsonPath("$.source") { value("TYPED") }
            jsonPath("$.values.recipient_class") { value("low") }
            jsonPath("$.values.amount") { value("10.00") }
        }
        mvc.get("/v1/cases/${case.id}/documents/${UUID.randomUUID()}/values") { header("Authorization", auth) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("document_not_found") }
        }
        mvc
            .get(
                "/v1/cases/${case.id}/documents/$doc/values",
            ) { header("Authorization", bearer(user())) }
            .andExpect { status { isNotFound() } }
    }

    @Test
    fun `field definitions of a type come from the engine, with the choices`() {
        val owner = user()
        val case = newCase(owner)
        mvc.get("/v1/cases/${case.id}/documents/fields/donation") { header("Authorization", bearer(owner)) }.andExpect {
            status { isOk() }
            jsonPath("$.fields[?(@.key=='recipient_class')].options.length()") { value(3) }
        }
        mvc.get("/v1/cases/${case.id}/documents/fields/nothing") { header("Authorization", bearer(owner)) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("document_type_unknown") }
        }
        mvc
            .get(
                "/v1/cases/${case.id}/documents/fields/donation",
            ) { header("Authorization", bearer(user())) }
            .andExpect { status { isNotFound() } }
    }

    @Test
    fun `removing one of two donations keeps the other, moves the version and refuses a stale one`() {
        val owner = user()
        val case = newCase(owner)
        val auth = bearer(owner)
        val keep = UUID.randomUUID()
        val drop = UUID.randomUUID()
        manual(auth, case.id, keep, "donation", """{"recipient_class":"low","amount":"10.00"}""").andExpect { status { isOk() } }
        manual(auth, case.id, drop, "donation", """{"recipient_class":"high","amount":"20.00"}""").andExpect { status { isOk() } }
        val before = cases.find(case.id)!!.version
        mvc.delete("/v1/cases/${case.id}/documents/$drop") { header("Authorization", auth) }.andExpect {
            status { isOk() }
            jsonPath("$.version") { value(before + 1) }
        }
        mvc.delete("/v1/cases/${case.id}/documents/$drop") { header("Authorization", auth) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("document_not_found") }
        }
        mvc
            .delete("/v1/cases/${case.id}/documents/$keep") {
                header("Authorization", auth)
                header("If-Match", "\"1\"")
            }.andExpect {
                status { isConflict() }
                jsonPath("$.code") { value("case_changed") }
            }
        val text =
            mvc
                .get("/v1/cases/${case.id}/documents") { header("Authorization", auth) }
                .andReturn()
                .response.contentAsString
        json.readTree(text)["documents"].map { it["documentId"].asText() } shouldBe listOf(keep.toString())
        mvc.delete("/v1/cases/${case.id}/documents/$keep") { header("Authorization", bearer(user())) }.andExpect { status { isNotFound() } }
        mvc
            .delete("/v1/cases/${case.id}/documents/$keep") {
                header("Authorization", delegated(owner, user(), Scopes.DOCUMENTS_READ))
            }.andExpect { status { isForbidden() } }
    }

    @Test
    fun `the case documents list is private to the owner and to delegates with documents read`() {
        val owner = user()
        val case = newCase(owner)
        val accountant = user()

        fun get(auth: String) = mvc.get("/v1/cases/${case.id}/documents") { header("Authorization", auth) }
        get(bearer(user())).andExpect { status { isNotFound() } }
        get(delegated(owner, accountant, Scopes.CASE_READ)).andExpect { status { isForbidden() } }
        get(delegated(owner, accountant, Scopes.DOCUMENTS_READ)).andExpect { status { isOk() } }
        mvc.get("/v1/cases/${UUID.randomUUID()}/documents") { header("Authorization", bearer(owner)) }.andExpect { status { isNotFound() } }
        mvc.get("/v1/cases/${case.id}/documents").andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `the idempotency store accepts an id once and forgets it on request`() {
        val store = JdbcIdempotencyStore(dataSource)
        val id = "test:" + UUID.randomUUID()
        store.firstTime(id) shouldBe true
        store.firstTime(id) shouldBe false
        store.forget(id)
        store.firstTime(id) shouldBe true
    }
}

/** The consumer end to end: a real message on the real NATS becomes a stored proposal. */
@SpringBootTest(
    properties = [
        "taxfiller.filing.consumer-enabled=true",
        "taxfiller.filing.nats-url=nats://localhost:4222",
        "taxfiller.filing.consumer-prefix=filing-test",
    ],
)
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class DocumentEventConsumerTest : DocumentsTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = registerDatabase(registry)
    }

    private fun waitFor(condition: () -> Boolean): Boolean {
        val end = System.currentTimeMillis() + 15_000
        while (System.currentTimeMillis() < end) {
            if (condition()) return true
            Thread.sleep(100)
        }
        return condition()
    }

    @Test
    fun `a document extracted message published to NATS is stored as a proposal`() {
        val owner = user()
        val case = newCase(owner)
        val doc = UUID.randomUUID()
        val failedDoc = UUID.randomUUID()
        Bus.connect("nats://localhost:4222", "filing-test-publisher").use { nc ->
            Bus.ensureStream(nc, "DOCUMENT", listOf("document.>"))
            val js = nc.jetStream()

            fun publish(
                subject: String,
                body: ByteArray,
            ) = js.publish(
                NatsMessage
                    .builder()
                    .subject(
                        subject,
                    ).headers(Headers().add("Nats-Msg-Id", UUID.randomUUID().toString()))
                    .data(body)
                    .build(),
            )
            publish("document.extracted", extractedEvent(case, doc))
            publish(
                "document.failed",
                json.writeValueAsBytes(
                    mapOf(
                        "documentId" to failedDoc,
                        "ownerId" to owner,
                        "caseId" to case.id,
                        "taxYear" to 2026,
                        "actorId" to owner,
                        "status" to "unknown",
                        "reason" to "unknown_document",
                    ),
                ),
            )
            try {
                waitFor { proposalStatus(doc) == "pending" && proposalStatus(failedDoc) == "failed" } shouldBe true
                mvc.get("/v1/cases/${case.id}/proposals/$doc") { header("Authorization", bearer(owner)) }.andExpect {
                    status { isOk() }
                    jsonPath("$.fields[0].key") { value("employer_eik") }
                }
            } finally {
                val jsm = nc.jetStreamManagement()
                listOf("extracted", "failed").forEach { runCatching { jsm.deleteConsumer("DOCUMENT", "filing-test-document-$it") } }
            }
        }
    }
}
