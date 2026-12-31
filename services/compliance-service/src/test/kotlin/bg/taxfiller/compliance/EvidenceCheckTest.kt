package bg.taxfiller.compliance

import bg.taxfiller.compliance.event.DocumentEventsListener
import bg.taxfiller.messaging.ComplianceEvents
import bg.taxfiller.messaging.DocumentEvents
import bg.taxfiller.messaging.Event
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired

/** V43: document-service asks whether its provisionally held files are referenced; the answer is about exactly those marks. */
class EvidenceCheckTest : ComplianceTestBase() {
    @Autowired lateinit var documents: DocumentEventsListener

    private val markedAt = "2026-12-31T08:15:30.123456Z"

    private fun ask(
        firm: String,
        vararg ids: String,
    ) {
        val question =
            mapOf(
                "schemaVersion" to 2,
                "eventId" to someone(),
                "occurredAt" to "2026-12-31T10:00:00Z",
                "firmId" to firm,
                "actorId" to null,
                "fieldFromTheFuture" to true,
                "items" to ids.map { mapOf("documentId" to it, "markedAt" to markedAt) },
            )
        documents.onEvidenceUnconfirmed(Event(DocumentEvents.EVIDENCE_UNCONFIRMED, json.writeValueAsBytes(question), someone(), 1))
    }

    private fun answers(firm: String): List<JsonNode> = outboxWhere(ComplianceEvents.AML_EVIDENCE_CHECKED, "firmId", firm)

    private fun referenced(answer: JsonNode): Map<String, Boolean> =
        answer["items"].associate { it["documentId"].asText() to it["referenced"].asBoolean() }

    private fun attach(
        file: Answer,
        who: Member,
        documentId: String,
    ): Answer =
        addPart("aml-files/${file.id}/documents", who, file.ifMatch(), mapOf("documentId" to documentId, "kind" to "id_card"))
            .also { it.status shouldBe 201 }

    @Test
    fun `each file is answered with the mark it was asked about, also when asked twice`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val attached = someone()
        val never = someone()
        attach(newFile(accountant), accountant, attached)
        repeat(2) { ask(firm, attached, never) }
        answers(firm).size shouldBe 2
        answers(firm).forEach { answer ->
            referenced(answer) shouldBe mapOf(attached to true, never to false)
            answer["items"].all { it["markedAt"].asText() == markedAt } shouldBe true
        }
    }

    @Test
    fun `a reference taken off a draft or of another firm is none, a superseded one still counts`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val document = someone()
        val stranger = accountant(newFirm())
        attach(newFile(stranger), stranger, document)
        ask(firm, document)
        referenced(answers(firm).last()) shouldBe mapOf(document to false)
        val file = attach(newFile(accountant), accountant, document)
        delete("aml-files/${file.id}/documents/$document", accountant, file.ifMatch()).status shouldBe 200
        ask(firm, document)
        referenced(answers(firm).last()) shouldBe mapOf(document to false)

        val answers = mapOf("country" to "BG", "cash" to "no", "pep" to "no", "owners" to "simple")
        val sent = attach(newFile(accountant, answers), accountant, document)
        val path = "aml-files/${sent.id}"
        val reviewer = accountant(firm)
        val submitted = move(path, accountant, completeChecks(sent, accountant).ifMatch(), "submitted")
        val approved = move(path, reviewer, submitted.ifMatch(), "approved")
        val open = move(path, reviewer, approved.ifMatch(), "rereview")
        delete("$path/documents/$document", accountant, open.ifMatch()).status shouldBe 200
        ask(firm, document)
        referenced(answers(firm).last()) shouldBe mapOf(document to true)
    }

    @Test
    fun `an empty question gets no answer`() {
        val firm = newFirm()
        ask(firm)
        answers(firm).shouldBeEmpty()
    }
}
