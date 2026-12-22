package bg.taxfiller.work

import bg.taxfiller.work.service.RequestReminderService
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import java.time.LocalDate

/** The line states of a return's request (AF58): the client's and the firm's moves, uploads, reminders and the sweep. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, RETURN_FLAGS_ON, SWEEP_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class ReturnLinesTest : ReturnTestBase() {
    @Autowired lateinit var reminders: RequestReminderService

    private data class Setup(
        val firm: String,
        val client: String,
        val caseId: String,
        val requestId: String,
        val contact: Member,
    )

    private fun setUp(
        vararg docs: Pair<String, Int>,
        from: LocalDate? = null,
    ): Setup {
        val firm = newFirm()
        val client = someone()
        val caseId = someone()
        val contact = contact(firm, client, listOf("upload"))
        requires(caseId, *docs, from = from)
        caseCreated(firm, client, caseId)
        syncNow()
        return Setup(firm, client, caseId, returnRequest(firm, caseId)!!["id"].asText(), contact)
    }

    private fun request(s: Setup): JsonNode = get("requests/${s.requestId}", partner(s.firm)).body!!

    private fun itemOf(
        s: Setup,
        docType: String,
    ): String = lineOf(request(s), docType)["id"].asText()

    private fun clientMove(
        s: Setup,
        docType: String,
        action: String,
        body: Any? = null,
        who: Member = s.contact,
    ): Answer {
        val version = request(s)["version"].asInt()
        return postAt("portal/requests/${s.requestId}/items/${itemOf(s, docType)}/$action", who, "\"$version\"", body)
    }

    private fun firmMove(
        s: Setup,
        docType: String,
        action: String,
        body: Any? = null,
    ): Answer {
        val version = request(s)["version"].asInt()
        return postAt("requests/${s.requestId}/items/${itemOf(s, docType)}/$action", partner(s.firm), "\"$version\"", body)
    }

    private fun portalLine(
        s: Setup,
        docType: String,
    ): JsonNode =
        get("portal/requests", s.contact)
            .body!!["items"]
            .first { it["id"].asText() == s.requestId }["lines"]
            .first { it.path("docType").asText() == docType }

    @Test
    fun `she does not have a document, says why, and takes it back`() {
        val s = setUp("employer_cert" to 1, "id_card" to 1)
        val answer = clientMove(s, "employer_cert", "dont-have", mapOf("note" to "The employer closed down"))
        answer.status shouldBe 200
        answer.etag shouldBe "\"${answer.body!!["version"].asInt()}\""
        val line = portalLine(s, "employer_cert")
        line["state"].asText() shouldBe "dont_have"
        line["stateNote"].asText() shouldBe "The employer closed down"
        lineChanges(s.requestId).last()["reason"].asText() shouldBe "client"
        lineChanges(s.requestId).last().toString() shouldNotContain "closed down"

        clientMove(s, "employer_cert", "dont-have").status shouldBe 409
        clientMove(s, "employer_cert", "reopen").status shouldBe 200
        portalLine(s, "employer_cert")["state"].asText() shouldBe "needed"
        portalLine(s, "employer_cert").has("stateNote") shouldBe false
    }

    @Test
    fun `not available yet takes a day at most twelve months ahead`() {
        val s = setUp("employer_cert" to 1)
        clientMove(s, "employer_cert", "later", mapOf("until" to "2027-07-01")).code shouldBe "until_too_far"
        clientMove(s, "employer_cert", "later", mapOf("until" to "2026-06-01")).status shouldBe 400
        clientMove(s, "employer_cert", "later", mapOf("until" to "2027-01-31")).status shouldBe 200
        val line = portalLine(s, "employer_cert")
        line["state"].asText() shouldBe "not_available_yet"
        line["availableFrom"].asText() shouldBe "2027-01-31"
    }

    @Test
    fun `another client's contact and a missing If-Match are refused`() {
        val s = setUp("employer_cert" to 1)
        val stranger = contact(s.firm, someone(), listOf("upload"))
        clientMove(s, "employer_cert", "dont-have", who = stranger).status shouldBe 404
        val item = itemOf(s, "employer_cert")
        postAt("portal/requests/${s.requestId}/items/$item/dont-have", s.contact, null, null).status shouldBe 428
    }

    @Test
    fun `an upload sends the line, the firm accepts it or sends it back with a reason that reopens it`() {
        val s = setUp("employer_cert" to 1, "id_card" to 1)
        upload(s.firm, s.client, itemOf(s, "employer_cert"))
        lineOf(request(s), "employer_cert")["state"].asText() shouldBe "sent"
        request(s)["status"]["key"].asText() shouldBe "partial"

        firmMove(s, "employer_cert", "accept").status shouldBe 200
        lineOf(request(s), "employer_cert")["state"].asText() shouldBe "accepted"

        firmMove(s, "employer_cert", "reject", mapOf("code" to "wrong_year", "note" to "This is for last year")).status shouldBe 200
        val line = portalLine(s, "employer_cert")
        line["state"].asText() shouldBe "rejected"
        line["received"].asBoolean() shouldBe false
        line["rejectReason"]["code"].asText() shouldBe "wrong_year"
        line["rejectReason"]["note"].asText() shouldBe "This is for last year"
        val notice = notices("work.request.item_rejected", "requestId", s.requestId).single()
        notice["recipientIds"].map { it.asText() } shouldBe listOf(s.contact.sub)
        notice.toString() shouldNotContain "last year"

        firmMove(s, "id_card", "accept").status shouldBe 409
        upload(s.firm, s.client, itemOf(s, "employer_cert"))
        val again = portalLine(s, "employer_cert")
        again["state"].asText() shouldBe "sent"
        again.has("rejectReason") shouldBe false
    }

    @Test
    fun `the request is complete when every required line is sent, accepted, not had or withdrawn`() {
        val s = setUp("employer_cert" to 1, "id_card" to 1)
        upload(s.firm, s.client, itemOf(s, "employer_cert"))
        clientMove(s, "id_card", "dont-have").status shouldBe 200
        request(s)["status"]["key"].asText() shouldBe "complete"
        firmMove(s, "id_card", "reopen").status shouldBe 200
        request(s)["status"]["key"].asText() shouldBe "partial"
    }

    @Test
    fun `no reminder before a line's day, and the sweep reopens it on the day`() {
        val s = setUp("bank_statement" to 1, from = LocalDate.of(2027, 1, 31))
        backdate(s, "2026-05-01")
        reminders.sweep()
        notices("work.request.missing", "requestId", s.requestId).shouldBeEmpty()

        setDay(s, "bank_statement", "2026-06-10")
        reminders.sweep()
        lineOf(request(s), "bank_statement")["state"].asText() shouldBe "needed"
        notices("work.request.item_available", "requestId", s.requestId) shouldHaveSize 1
        lineChanges(s.requestId).last()["reason"].asText() shouldBe "sweep"
        notices("work.request.missing", "requestId", s.requestId) shouldHaveSize 1

        reminders.sweep()
        notices("work.request.missing", "requestId", s.requestId) shouldHaveSize 1
    }

    @Test
    fun `a request with only lines she has answered is not reminded`() {
        val s = setUp("employer_cert" to 1, "id_card" to 1)
        clientMove(s, "employer_cert", "later", mapOf("until" to "2026-09-01")).status shouldBe 200
        clientMove(s, "id_card", "dont-have").status shouldBe 200
        backdate(s, "2026-05-01")
        reminders.sweep()
        notices("work.request.missing", "requestId", s.requestId).shouldBeEmpty()
        notices("work.request.reminder", "requestId", s.requestId).shouldBeEmpty()
    }

    /** The request went out on [day] (the weekly reminder counts from it). */
    private fun backdate(
        s: Setup,
        day: String,
    ) = inFirm(s.firm) {
        jdbc
            .sql("update doc_request set data = jsonb_set(data, '{sentOn}', to_jsonb(cast(? as text))) where id = cast(? as uuid)")
            .params(day, s.requestId)
            .update()
    }

    /** The line of [docType] is available from [day]. */
    private fun setDay(
        s: Setup,
        docType: String,
        day: String,
    ) = inFirm(s.firm) {
        val items = request(s)["data"]["items"].map { item -> json.convertValue(item, Map::class.java).toMutableMap() }
        items.filter { it["docType"] == docType }.forEach { it["availableFrom"] = day }
        jdbc
            .sql("update doc_request set data = jsonb_set(data, '{items}', cast(? as jsonb)) where id = cast(? as uuid)")
            .params(json.writeValueAsString(items), s.requestId)
            .update()
    }
}
