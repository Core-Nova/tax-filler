package bg.taxfiller.filing.unit

import bg.taxfiller.filing.mapper.DocumentMapper
import bg.taxfiller.filing.mapper.InterviewMapper
import bg.taxfiller.filing.model.DocumentValues
import bg.taxfiller.filing.model.InterviewStep
import bg.taxfiller.filing.model.Proposal
import bg.taxfiller.filing.model.ProposalView
import bg.taxfiller.filing.model.StoredEntry
import bg.taxfiller.jurisdiction.LocalText
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

class MappersTest {
    private val case = aCase(version = 7)

    @Test
    fun `an interview step maps to the response with the case, the engine step, the current value and the answers`() {
        val step = Json.tree("""{"question":{"key":"q1"}}""")
        val r = InterviewMapper.toResponse(InterviewStep(case, step, "yes", mapOf("q1" to "yes")))
        r.case.id shouldBe case.id
        r.case.version shouldBe 7
        r.step shouldBe step
        r.currentValue shouldBe "yes"
        r.answers shouldBe mapOf("q1" to "yes")
    }

    @Test
    fun `stored answers map with the case`() {
        val r = InterviewMapper.toResponse(case, mapOf("q1" to 2, "q2" to null))
        r.case.status shouldBe "in_progress"
        r.answers shouldBe mapOf("q1" to 2, "q2" to null)
    }

    @Test
    fun `a stored entry lists its values in order`() {
        val doc = DocumentValues(UUID.randomUUID(), "employment", "typed", linkedMapOf("employer" to "Synthetic Ltd", "gross" to "10.00"))
        val r = DocumentMapper.toResponse(StoredEntry(case, doc))
        r.documentId shouldBe doc.documentId
        r.docType shouldBe "employment"
        r.source shouldBe "typed"
        r.items.map { it.key } shouldBe listOf("employer", "gross")
        r.items.map { it.value } shouldBe listOf("Synthetic Ltd", "10.00")
    }

    private fun proposal(fields: String) =
        Proposal(
            documentId = UUID.randomUUID(),
            caseId = case.id,
            docType = "employment",
            fields = Json.tree(fields),
            reason = null,
            receivedAt = Instant.parse("2027-02-01T10:00:00Z"),
            status = "pending",
            warnings = Json.tree("[]"),
        )

    @Test
    fun `a proposal lists the pack's fields with labels, empty when the scan did not find them, then extra scanned fields`() {
        val p =
            proposal(
                """[{"key":"gross","type":"money","value":"100.00","confidence":0.9,"page":1,"bbox":[1,2,3,4]},
                    {"key":"stray","type":"text","value":"s","confidence":0.4}]""",
            )
        val defs =
            Json.tree(
                """{"fields":[{"key":"employer","type":"text","required":true,"label":{"bg":"Работодател"}},
                              {"key":"gross","type":"money","required":false,"label":{"bg":"Брутен доход"}}]}""",
            )
        val r = DocumentMapper.toResponse(ProposalView(p, defs))
        r.fields shouldHaveSize 3
        val employer = r.fields[0]
        employer.key shouldBe "employer"
        employer.required shouldBe true
        employer.value shouldBe null
        employer.confidence shouldBe 0.0
        val gross = r.fields[1]
        gross.value shouldBe "100.00"
        gross.confidence shouldBe 0.9
        gross.page shouldBe 1
        gross.bbox?.size() shouldBe 4
        val stray = r.fields[2]
        stray.key shouldBe "stray"
        stray.label[LocalText.DEFAULT_FALLBACK]?.asText() shouldBe "stray"
        stray.required shouldBe false
    }

    @Test
    fun `a proposal of a type the engine does not know lists the scanned fields only`() {
        val r = DocumentMapper.toResponse(ProposalView(proposal("""[{"key":"a","value":null}]"""), null))
        r.fields.map { it.key } shouldBe listOf("a")
        r.fields.single().type shouldBe "text"
        r.fields.single().value shouldBe null
        r.status shouldBe "pending"
    }
}
