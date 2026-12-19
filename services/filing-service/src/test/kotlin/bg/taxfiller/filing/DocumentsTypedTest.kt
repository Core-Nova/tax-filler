package bg.taxfiller.filing

import bg.taxfiller.filing.service.ProposalIntake
import bg.taxfiller.security.Scopes
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.get
import java.util.UUID
import javax.sql.DataSource

@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class DocumentsTypedTest : DocumentsTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = registerDatabase(registry)
    }

    @Autowired lateinit var intake: ProposalIntake

    @Autowired lateinit var engine: FakeEngine

    @Autowired lateinit var dataSource: DataSource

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
}
