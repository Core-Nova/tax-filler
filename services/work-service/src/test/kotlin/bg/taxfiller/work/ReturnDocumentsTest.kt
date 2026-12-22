package bg.taxfiller.work

import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.nulls.shouldBeNull
import io.kotest.matchers.nulls.shouldNotBeNull
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import java.time.LocalDate

/** The return's document request (AF58, `portal.return_documents` on): the sync from filing's required list. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, RETURN_FLAGS_ON, SWEEP_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class ReturnDocumentsTest : ReturnTestBase() {
    @Test
    fun `a firm client's case gets one return request with a line per required document and copy`() {
        val firm = newFirm()
        val client = someone()
        val caseId = someone()
        requires(caseId, "employer_cert" to 2, "id_card" to 1)
        caseCreated(firm, client, caseId)
        syncNow()

        val request = returnRequest(firm, caseId).shouldNotBeNull()
        request["data"]["kind"].asText() shouldBe "return"
        val lines = request["data"]["items"]
        lines.map { "${it["docType"].asText()}#${it["copy"].asInt()}" } shouldContainExactly
            listOf("employer_cert#1", "employer_cert#2", "id_card#1")
        lines.map { it["state"].asText() }.distinct() shouldContainExactly listOf("needed")
        lines.map { it["source"].asText() }.distinct() shouldContainExactly listOf("rules")
        lineChanges(request["id"].asText()) shouldHaveSize 3

        syncNow()
        caseCreated(firm, client, caseId)
        syncNow()
        returnRequest(firm, caseId)!!["data"]["items"] shouldHaveSize 3
    }

    @Test
    fun `a document available later starts as not available yet`() {
        val firm = newFirm()
        val caseId = someone()
        requires(caseId, "bank_statement" to 1, from = LocalDate.of(YEAR + 1, 1, 31))
        caseCreated(firm, someone(), caseId)
        syncNow()

        val line = lineOf(returnRequest(firm, caseId)!!, "bank_statement")
        line["state"].asText() shouldBe "not_available_yet"
        line["availableFrom"].asText() shouldBe "${YEAR + 1}-01-31"
    }

    @Test
    fun `lines no longer needed are withdrawn, a sent file stays, and a line needed again comes back`() {
        val firm = newFirm()
        val client = someone()
        val caseId = someone()
        requires(caseId, "employer_cert" to 1, "rent_contract" to 1, "id_card" to 1)
        caseCreated(firm, client, caseId)
        syncNow()
        val first = returnRequest(firm, caseId)!!
        val document = upload(firm, client, lineOf(first, "rent_contract")["id"].asText())

        requires(caseId, "employer_cert" to 1, "donation_receipt" to 1)
        resync(firm, caseId)
        syncNow()
        val second = returnRequest(firm, caseId)!!
        lineOf(second, "id_card")["state"].asText() shouldBe "withdrawn"
        lineOf(second, "rent_contract")["state"].asText() shouldBe "withdrawn"
        lineOf(second, "rent_contract")["documentId"].asText() shouldBe document
        lineOf(second, "donation_receipt")["state"].asText() shouldBe "needed"
        lineOf(second, "employer_cert")["state"].asText() shouldBe "needed"

        requires(caseId, "employer_cert" to 1, "rent_contract" to 1, "id_card" to 1)
        resync(firm, caseId)
        syncNow()
        val third = returnRequest(firm, caseId)!!
        lineOf(third, "rent_contract")["state"].asText() shouldBe "sent"
        lineOf(third, "id_card")["state"].asText() shouldBe "needed"
        lineOf(third, "donation_receipt")["state"].asText() shouldBe "withdrawn"
    }

    @Test
    fun `the sync never touches a line the firm added by hand`() {
        val firm = newFirm()
        val client = someone()
        val caseId = someone()
        requires(caseId, "employer_cert" to 1)
        caseCreated(firm, client, caseId)
        syncNow()
        val request = returnRequest(firm, caseId)!!
        val partner = partner(firm)
        val items = request["data"]["items"].map { mapOf("id" to it["id"].asText(), "title" to it["title"].asText()) }
        val edited =
            patch(
                "requests/${request["id"].asText()}",
                partner,
                "\"${request["version"].asInt()}\"",
                mapOf("items" to items + mapOf("title" to "Signed engagement letter")),
            )
        edited.status shouldBe 200

        requires(caseId, "id_card" to 1)
        resync(firm, caseId)
        syncNow()
        val after = returnRequest(firm, caseId)!!["data"]["items"]
        val byHand = after.first { it["title"].asText() == "Signed engagement letter" }
        byHand.has("source") shouldBe false
        byHand.has("state") shouldBe false
        lineOf(returnRequest(firm, caseId)!!, "employer_cert")["state"].asText() shouldBe "withdrawn"
    }

    @Test
    fun `nothing changes while the case is locked, and unlocking syncs again`() {
        val firm = newFirm()
        val caseId = someone()
        requires(caseId, "employer_cert" to 1)
        caseCreated(firm, someone(), caseId)
        syncNow()
        caseStatus(firm, caseId, "ready_for_review", "awaiting_client_approval")

        requires(caseId, "employer_cert" to 1, "id_card" to 1)
        resync(firm, caseId)
        syncNow()
        returnRequest(firm, caseId)!!["data"]["items"] shouldHaveSize 1

        caseStatus(firm, caseId, "awaiting_client_approval", "in_progress")
        syncNow()
        returnRequest(firm, caseId)!!["data"]["items"] shouldHaveSize 2
    }

    @Test
    fun `filing not answering keeps the sync for a later try`() {
        val firm = newFirm()
        val caseId = someone()
        requires(caseId, "employer_cert" to 1)
        required.down = true
        try {
            caseCreated(firm, someone(), caseId)
            syncNow()
            returnRequest(firm, caseId).shouldBeNull()
            inFirm(firm) {
                jdbc
                    .sql("select attempts from return_sync where case_id = cast(? as uuid)")
                    .param(caseId)
                    .query(Int::class.java)
                    .single()
            } shouldBe 1
        } finally {
            required.down = false
        }
    }

    @Test
    fun `an answer schedules the sync after the debounce`() {
        val firm = newFirm()
        val caseId = someone()
        requires(caseId)
        caseCreated(firm, someone(), caseId)
        syncNow()
        requires(caseId, "employer_cert" to 1)
        returns.onCaseAnswersChanged(event("case.answers_changed", caseEvent(caseId, firm)))
        syncNow()
        returnRequest(firm, caseId).shouldBeNull()
        val due =
            inFirm(firm) {
                jdbc
                    .sql("select due_at from return_sync where case_id = cast(? as uuid)")
                    .param(caseId)
                    .query(java.sql.Timestamp::class.java)
                    .single()
                    .toInstant()
            }
        (due.epochSecond - TEST_NOW.epochSecond) shouldBe 60L
    }

    @Test
    fun `every later answer schedules the sync again, and an event without its firm finds it`() {
        val firm = newFirm()
        val caseId = someone()
        requires(caseId)
        caseCreated(firm, someone(), caseId)
        syncNow()
        returns.onCaseAnswersChanged(event("case.answers_changed", caseEvent(caseId, null)))
        returns.onCaseAnswersChanged(event("case.answers_changed", caseEvent(caseId, firm)))
        inFirm(firm) {
            jdbc
                .sql("select count(*) from return_sync where case_id = cast(? as uuid)")
                .param(caseId)
                .query(Int::class.java)
                .single()
        } shouldBe 1
        returns.onCaseAnswersChanged(event("case.answers_changed", caseEvent(someone(), null)))
    }
}
