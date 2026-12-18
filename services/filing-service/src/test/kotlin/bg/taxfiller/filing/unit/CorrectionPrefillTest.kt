package bg.taxfiller.filing.unit

import bg.taxfiller.filing.entity.TaxpayerDetailsRow
import bg.taxfiller.filing.mapper.TaxpayerDetailsMapper
import bg.taxfiller.filing.model.DocumentValues
import bg.taxfiller.filing.model.HistoryChange
import bg.taxfiller.filing.model.HistoryKind
import bg.taxfiller.filing.model.Item
import bg.taxfiller.filing.model.TaxpayerDetails
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.ItemRepository
import bg.taxfiller.filing.repository.TaxpayerDetailsRepository
import bg.taxfiller.filing.service.CorrectionPrefill
import bg.taxfiller.web.ConflictException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.util.UUID

/** A correction starts as a full copy of the frozen filed case, each part with its history entry. */
class CorrectionPrefillTest {
    private val cases = mock(CaseRepository::class.java)
    private val details = mock(TaxpayerDetailsRepository::class.java)
    private val mapper = mock(TaxpayerDetailsMapper::class.java)
    private val items = mock(ItemRepository::class.java)
    private val prefill = CorrectionPrefill(cases, details, mapper, items)
    private val original = aCase(version = 9)
    private val correction = UUID.randomUUID()
    private val actor = UUID.randomUUID()

    @Test
    fun `a correction taken over by someone else in between is 409`() {
        `when`(cases.bumpVersion(correction, 0, actor)).thenReturn(null)
        shouldThrow<ConflictException> { prefill.copy(original, correction, actor) }.code shouldBe "case_changed"
        verify(cases, never()).answers(original.id)
    }

    @Test
    fun `answers with a value, details and each document are copied as version one with history`() {
        `when`(cases.bumpVersion(correction, 0, actor)).thenReturn(1)
        `when`(cases.answers(original.id)).thenReturn(mapOf("a" to "x", "b" to null))
        val row = TaxpayerDetailsRow(original.id, null, null, null, null, null, null, null, null, emptyMap(), actor)
        val opened = TaxpayerDetails(firstName = "Ana")
        val newRow = row.copy(caseId = correction)
        `when`(details.find(original.id)).thenReturn(row)
        `when`(mapper.toModel(row)).thenReturn(opened)
        `when`(mapper.toRow(correction, opened, actor)).thenReturn(newRow)
        val doc = UUID.randomUUID()
        `when`(items.forCase(original.id)).thenReturn(
            listOf(Item(doc, "employment", "gross", "10.00", "typed"), Item(doc, "employment", "note", null, "typed")),
        )

        prefill.copy(original, correction, actor) shouldBe 1

        verify(cases).writeAnswer(correction, "a", "x", actor, 1)
        verify(cases, never()).writeAnswer(correction, "b", "x", actor, 1)
        verify(details).save(newRow)
        verify(items).replaceForDocument(correction, DocumentValues(doc, "employment", "typed", mapOf("gross" to "10.00")), actor)
        val link = mapOf("originalCaseId" to original.id.toString(), "originalVersion" to 9)
        verify(cases).recordHistory(HistoryChange(correction, HistoryKind.CORRECTION_STARTED, original.id.toString(), actor, 1, null, link))
        verify(cases).recordHistory(HistoryChange(correction, HistoryKind.DETAILS_CHANGED, "details", actor, 1, null, opened))
    }

    @Test
    fun `a filed case without details copies no details and no details history`() {
        `when`(cases.bumpVersion(correction, 0, actor)).thenReturn(1)
        `when`(cases.answers(original.id)).thenReturn(emptyMap())
        `when`(details.find(original.id)).thenReturn(null)
        `when`(items.forCase(original.id)).thenReturn(emptyList())
        prefill.copy(original, correction, actor)
        verify(details, never()).save(anyK())
    }
}
