package bg.taxfiller.filing.unit

import bg.taxfiller.filing.dto.CreateDocumentRequestBody
import bg.taxfiller.filing.dto.RequestedItemBody
import bg.taxfiller.filing.mapper.CorrectionMapper
import bg.taxfiller.filing.mapper.DocumentRequestMapper
import bg.taxfiller.filing.model.CorrectionBlock
import bg.taxfiller.filing.model.CorrectionPhase
import bg.taxfiller.filing.model.CorrectionState
import bg.taxfiller.filing.model.CorrectionWindow
import bg.taxfiller.filing.model.DismissReason
import bg.taxfiller.filing.model.DocumentRequest
import bg.taxfiller.filing.model.DocumentRequestItem
import bg.taxfiller.filing.model.DocumentRequestLimits
import bg.taxfiller.filing.model.DocumentRequestStatus
import bg.taxfiller.filing.model.Masking
import bg.taxfiller.filing.model.RequestItemStatus
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** Correction windows (PV20), the document-request vocabulary (N12) and the mask of personal numbers. */
class CorrectionAndRequestsTest {
    private val window =
        CorrectionWindow(LocalDate.parse("2027-04-30"), LocalDate.parse("2032-12-31"), "synthetic legal reference", verify = true)

    @Test
    fun `until the deadline a new return replaces the filed one, the deadline day included`() {
        CorrectionPhase.on(window, LocalDate.parse("2027-01-01")) shouldBe CorrectionPhase.REPLACES_ORIGINAL
        CorrectionPhase.on(window, LocalDate.parse("2027-04-30")) shouldBe CorrectionPhase.REPLACES_ORIGINAL
    }

    @Test
    fun `after the deadline and up to the limit one correction is allowed, the limit day included`() {
        CorrectionPhase.on(window, LocalDate.parse("2027-05-01")) shouldBe CorrectionPhase.ONE_CORRECTION
        CorrectionPhase.on(window, LocalDate.parse("2032-12-31")) shouldBe CorrectionPhase.ONE_CORRECTION
    }

    @Test
    fun `after the limit only the authority's procedure is left`() {
        CorrectionPhase.on(window, LocalDate.parse("2033-01-01")) shouldBe CorrectionPhase.NRA_PROCEDURE
    }

    @Test
    fun `without a window the phase is unknown`() {
        CorrectionPhase.on(null, LocalDate.parse("2027-01-01")) shouldBe CorrectionPhase.UNKNOWN
    }

    @Test
    fun `an open state maps to a startable correction with a notice after the deadline`() {
        val case = aCase()
        val dto = CorrectionMapper.toDto(CorrectionState(case, null, null, CorrectionPhase.ONE_CORRECTION, window))
        dto.canStart shouldBe true
        dto.blockedBy shouldBe null
        dto.noticeRequired shouldBe true
        dto.phase shouldBe "one_correction"
        dto.window?.correctionLimit shouldBe window.correctionLimit
        dto.kind shouldBe "original"
    }

    @Test
    fun `a blocked state names its code and needs no notice before the deadline`() {
        val open = UUID.randomUUID()
        val dto = CorrectionMapper.toDto(CorrectionState(aCase(), open, CorrectionBlock.OPEN, CorrectionPhase.REPLACES_ORIGINAL, null))
        dto.canStart shouldBe false
        dto.blockedBy shouldBe "correction_already_open"
        dto.noticeRequired shouldBe false
        dto.window shouldBe null
        CorrectionBlock.entries.map { it.code } shouldBe listOf("case_not_filed", "correction_already_open", "not_latest_return")
    }

    @Test
    fun `a request body maps to items, a missing kind becomes blank for the service to refuse`() {
        val body = CreateDocumentRequestBody(listOf(RequestedItemBody("employment", "last year's"), RequestedItemBody(null, null)))
        val items = DocumentRequestMapper.items(body)
        items.map { it.docType } shouldBe listOf("employment", "")
        items.map { it.note } shouldBe listOf("last year's", null)
        DocumentRequestMapper.items(CreateDocumentRequestBody(null)) shouldBe emptyList()
    }

    @Test
    fun `a request maps to its wire values`() {
        val t = Instant.parse("2027-03-01T10:00:00Z")
        val item = DocumentRequestItem(UUID.randomUUID(), "rent", null, RequestItemStatus.DISMISSED, DismissReason.DONT_HAVE, null, t)
        val received = DocumentRequestItem(UUID.randomUUID(), "sale", "note", RequestItemStatus.RECEIVED, null, UUID.randomUUID(), t)
        val request =
            DocumentRequest(
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.randomUUID(),
                DocumentRequestStatus.COMPLETE,
                t,
                t,
                listOf(item, received),
            )
        val dto = DocumentRequestMapper.toDto(request)
        dto.status shouldBe "complete"
        dto.items.map { it.status } shouldBe listOf("dismissed", "received")
        dto.items.first().dismissReason shouldBe "dont_have"
        dto.items.last().dismissReason shouldBe null
    }

    @Test
    fun `wire values of the request vocabulary round trip and the doc type pattern is closed`() {
        DocumentRequestStatus.entries.forEach { DocumentRequestStatus.fromWire(it.wire) shouldBe it }
        RequestItemStatus.entries.forEach { RequestItemStatus.fromWire(it.wire) shouldBe it }
        DismissReason.entries.forEach { DismissReason.fromWire(it.wire) shouldBe it }
        DismissReason.fromWire("because") shouldBe null
        DismissReason.fromWire(null) shouldBe null
        DocumentRequestLimits.DOC_TYPE.matches("sb_45_1") shouldBe true
        DocumentRequestLimits.DOC_TYPE.matches("Employment") shouldBe false
        DocumentRequestLimits.DOC_TYPE.matches("a".repeat(65)) shouldBe false
        DocumentRequestLimits.DOC_TYPE.matches("") shouldBe false
    }

    @Test
    fun `a personal number is masked but for its last four and the echoed mask is recognised`() {
        Masking.egn("1234567890") shouldBe "******7890"
        Masking.egn("123") shouldBe "123"
        Masking.egn("") shouldBe ""
        Masking.isMaskOf(" ******7890 ", "1234567890") shouldBe true
        Masking.isMaskOf("******7891", "1234567890") shouldBe false
        Masking.isMaskOf("1234567890", "1234567890") shouldBe false
    }
}
