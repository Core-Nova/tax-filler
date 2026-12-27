package bg.taxfiller.filing.unit

import bg.taxfiller.filing.event.DocumentArrivals
import bg.taxfiller.filing.model.DocumentPlacement
import bg.taxfiller.filing.model.Proposal
import bg.taxfiller.filing.repository.ProposalRepository
import bg.taxfiller.filing.service.DocumentPlacementService
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.time.Instant
import java.util.UUID

class DocumentPlacementServiceTest {
    private val proposals = mock(ProposalRepository::class.java)
    private val arrivals = mock(DocumentArrivals::class.java)
    private val service = DocumentPlacementService(proposals, arrivals)
    private val case = aCase()
    private val id = UUID.randomUUID()

    private fun stored(
        status: String,
        docType: String? = "invoice",
    ) {
        val at = Instant.parse("2027-02-01T10:00:00Z")
        `when`(proposals.find(case.id, id)).thenReturn(Proposal(id, case.id, docType, Json.tree("[]"), null, at, status, Json.tree("[]")))
    }

    @Test
    fun `keeps a document read as another type on the tile it was added to`() {
        stored("pending")
        service.place(case, id, "sb_45_1") shouldBe DocumentPlacement(id, "sb_45_1", "invoice")
        verify(proposals).place(case.id, id, "sb_45_1")
        verify(arrivals).added(case.id, id, "sb_45_1")
    }

    @Test
    fun `places a document the scanner could not recognise`() {
        stored("failed", docType = null)
        service.place(case, id, "court_letter").readType shouldBe null
    }

    @ParameterizedTest
    @ValueSource(strings = ["confirmed", "discarded"])
    fun `a document whose values are in the return stays under its type`(status: String) {
        stored(status)
        shouldThrow<ConflictException> { service.place(case, id, "sb_45_1") }.code shouldBe "proposal_already_confirmed"
        verify(proposals, never()).place(case.id, id, "sb_45_1")
    }

    @Test
    fun `needs a document and a type key`() {
        shouldThrow<NotFoundException> { service.place(case, id, "sb_45_1") }.code shouldBe "proposal_not_found"
        listOf(null, "", "Not a key", "x".repeat(65)).forEach {
            shouldThrow<ProblemException> { service.place(case, id, it) }.code shouldBe "doc_type_required"
        }
    }
}
