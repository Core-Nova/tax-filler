package bg.taxfiller.filing.unit

import bg.taxfiller.filing.event.DocumentArrivals
import bg.taxfiller.filing.event.DocumentReminders
import bg.taxfiller.filing.model.ScannedDocument
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.ProposalRepository
import bg.taxfiller.filing.service.ProposalIntake
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.ArgumentCaptor
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.`when`
import java.util.UUID

/** Document events become proposals only for a case that matches; a bad event is dropped, never thrown. */
class ProposalIntakeTest {
    private val cases = mock(CaseRepository::class.java)
    private val proposals = mock(ProposalRepository::class.java)
    private val reminders = mock(DocumentReminders::class.java)
    private val arrivals = RecordingArrivals()
    private val json = ObjectMapper()
    private val intake = ProposalIntake(cases, proposals, json, reminders, arrivals)
    private val case = aCase(taxYear = 2026)
    private val docId = UUID.randomUUID()

    class RecordingArrivals : DocumentArrivals {
        val added = mutableListOf<String>()

        override fun added(
            caseId: UUID,
            documentId: UUID,
            docType: String,
        ) {
            added.add(docType)
        }
    }

    private fun event(
        fields: String = """[{"key":"gross","value":"1.00"}]""",
        owner: UUID = case.taxpayerId,
        year: Int = 2026,
        extra: String = """"docType":"employment","fields":$fields""",
    ) = """{"documentId":"$docId","caseId":"${case.id}","ownerId":"$owner","taxYear":$year,$extra}""".toByteArray()

    private fun known() = `when`(cases.find(case.id)).thenReturn(case)

    private fun savedWarnings(): JsonNode {
        val scan: ArgumentCaptor<ScannedDocument> = ArgumentCaptor.forClass(ScannedDocument::class.java)
        val warnings: ArgumentCaptor<JsonNode> = ArgumentCaptor.forClass(JsonNode::class.java)
        verify(proposals).savePending(scan.captureK(), warnings.captureK())
        return warnings.value
    }

    @Test
    fun `an extracted document becomes a pending proposal and starts the reminder and the request match`() {
        known()
        intake.handle(ProposalIntake.SUBJECT_EXTRACTED, event())
        savedWarnings().size() shouldBe 0
        verify(reminders).waiting(case.id, case.taxpayerId, docId)
        arrivals.added shouldBe listOf("employment")
    }

    @Test
    fun `a scanned year that differs is kept with a year_mismatch warning`() {
        known()
        intake.handle(ProposalIntake.SUBJECT_EXTRACTED, event("""[{"key":"tax_year","value":"2025"}]"""))
        val w = savedWarnings()
        w.size() shouldBe 1
        w[0]["code"].asText() shouldBe "year_mismatch"
        w[0]["documentYear"].asInt() shouldBe 2025
        w[0]["caseYear"].asInt() shouldBe 2026
    }

    @Test
    fun `a numeric year is read too and the same year gives no warning`() {
        known()
        intake.handle(ProposalIntake.SUBJECT_EXTRACTED, event("""[{"key":"tax_year","value":2026}]"""))
        savedWarnings().size() shouldBe 0
    }

    @Test
    fun `an unreadable year gives no warning`() {
        known()
        intake.handle(ProposalIntake.SUBJECT_EXTRACTED, event("""[{"key":"tax_year","value":"twenty"}]"""))
        savedWarnings().size() shouldBe 0
    }

    @Test
    fun `a failed scan is stored with its reason cut at 64 characters or a default`() {
        known()
        intake.handle(ProposalIntake.SUBJECT_FAILED, event(extra = """"reason":"${"r".repeat(100)}""""))
        verify(proposals).saveFailed(docId, case.id, "r".repeat(64), null)
        intake.handle(ProposalIntake.SUBJECT_FAILED, event(extra = """"x":1"""))
        verify(proposals).saveFailed(docId, case.id, "failed", null)
    }

    private fun dropped(
        data: ByteArray,
        subject: String = ProposalIntake.SUBJECT_EXTRACTED,
    ) {
        intake.handle(subject, data)
        verify(proposals, never()).savePending(anyK(), anyK())
        verify(proposals, never()).saveFailed(anyK(), anyK(), anyK(), anyK())
        verifyNoInteractions(reminders)
        arrivals.added shouldBe emptyList()
    }

    @Test
    fun `malformed json and bad ids are dropped without throwing`() {
        dropped("not json".toByteArray())
        dropped("""{"caseId":"${case.id}"}""".toByteArray())
        dropped("""{"documentId":"$docId","caseId":"nope"}""".toByteArray())
        dropped("""{"documentId":"$docId","caseId":"${case.id}","ownerId":5}""".toByteArray())
    }

    @Test
    fun `an unknown case, another owner or another year is dropped`() {
        dropped(event())
        known()
        dropped(event(owner = UUID.randomUUID()))
        dropped(event(year = 2025))
    }

    @Test
    fun `a missing type or fields, and an unknown subject, are dropped`() {
        known()
        dropped(event(extra = """"fields":[]"""))
        dropped(event(extra = """"docType":"employment""""))
        dropped(event(extra = """"docType":"employment","fields":{}"""))
        dropped(event(), subject = "document.deleted")
    }
}
