package bg.taxfiller.filing.unit

import bg.taxfiller.filing.model.DataCategory
import bg.taxfiller.filing.model.Item
import bg.taxfiller.filing.model.Proposal
import bg.taxfiller.filing.model.StoredDocument
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.ItemRepository
import bg.taxfiller.filing.repository.ProposalRepository
import bg.taxfiller.filing.service.CaseDocumentsService
import bg.taxfiller.web.NotFoundException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import java.time.Instant
import java.util.UUID

class CaseDocumentsServiceTest {
    private val cases = mock(CaseRepository::class.java)
    private val proposals = mock(ProposalRepository::class.java)
    private val items = mock(ItemRepository::class.java)
    private val engine = StubEngineClient()
    private val events = RecordingEvents()
    private val service = CaseDocumentsService(cases, proposals, items, engine, events)
    private val case = aCase()
    private val owner = delegateOf(case)
    private val token = "synthetic-token"
    private val t1 = Instant.parse("2027-02-01T10:00:00Z")
    private val t2 = Instant.parse("2027-02-02T10:00:00Z")
    private val t3 = Instant.parse("2027-02-03T10:00:00Z")

    private fun proposal(
        status: String,
        at: Instant,
        id: UUID = UUID.randomUUID(),
        warnings: String = "[]",
    ) = Proposal(id, case.id, "employment", Json.tree("[]"), null, at, status, Json.tree(warnings))

    @Test
    fun `the required list is the engine's answer for the stored answers`() {
        `when`(cases.answers(case.id)).thenReturn(mapOf("q" to "a"))
        engine.required = Json.tree("""{"documents":[{"docType":"employment"}]}""")
        service.required(case, token) shouldBe engine.required
    }

    @Test
    fun `a delegate's look at the documents is recorded`() {
        `when`(items.documentsForCase(case.id)).thenReturn(emptyList())
        `when`(proposals.forCase(case.id)).thenReturn(emptyList())
        service.documents(case, owner, token).documents shouldBe emptyList()
        events.reads shouldBe listOf(DataCategory.DOCUMENTS)
    }

    @Test
    fun `proposals are listed by their state and sorted by time`() {
        val pending = proposal("pending", t3, warnings = """[{"code":"year_mismatch"}]""")
        val confirmed = proposal("confirmed", t1)
        val discarded = proposal("discarded", t2)
        val failed = proposal("failed", t2.plusSeconds(1))
        `when`(items.documentsForCase(case.id)).thenReturn(emptyList())
        `when`(proposals.forCase(case.id)).thenReturn(listOf(pending, failed, discarded, confirmed))
        val docs = service.documents(case, owner, token).documents
        docs.map { it.documentId } shouldBe listOf(confirmed.documentId, discarded.documentId, failed.documentId, pending.documentId)
        docs.map { it.status } shouldBe listOf("confirmed", "confirmed", "failed", "proposed")
        docs.map { it.source } shouldBe listOf("SCANNED", "TYPED", "SCANNED", "SCANNED")
        docs.last().warnings.size() shouldBe 1
        docs[2].warnings.size() shouldBe 0
    }

    @Test
    fun `a stored scanned document shows its proposal's warnings and hides the proposal`() {
        val id = UUID.randomUUID()
        val p = proposal("confirmed", t1, id, """[{"code":"year_mismatch"}]""")
        `when`(proposals.forCase(case.id)).thenReturn(listOf(p))
        `when`(items.documentsForCase(case.id)).thenReturn(listOf(StoredDocument(id, "employment", id.toString(), t2)))
        val docs = service.documents(case, owner, token).documents
        docs.size shouldBe 1
        docs.single().source shouldBe "SCANNED"
        docs.single().warnings.size() shouldBe 1
        docs.single().at shouldBe t2
    }

    @Test
    fun `a typed document has no warnings even if a proposal had some`() {
        val id = UUID.randomUUID()
        `when`(proposals.forCase(case.id)).thenReturn(listOf(proposal("discarded", t1, id, """[{"code":"x"}]""")))
        `when`(items.documentsForCase(case.id)).thenReturn(listOf(StoredDocument(id, "employment", "typed", t2)))
        val doc = service.documents(case, owner, token).documents.single()
        doc.source shouldBe "TYPED"
        doc.warnings.size() shouldBe 0
    }

    @Test
    fun `the label is the labelField value, trimmed and cut at 80 characters`() {
        val named = UUID.randomUUID()
        val blank = UUID.randomUUID()
        val long = UUID.randomUUID()
        `when`(proposals.forCase(case.id)).thenReturn(emptyList())
        `when`(items.documentsForCase(case.id)).thenReturn(
            listOf(named, blank, long).map { StoredDocument(it, "employment", "typed", t1) },
        )
        `when`(cases.answers(case.id)).thenReturn(emptyMap())
        engine.required = Json.tree("""{"documents":[{"docType":"employment","labelField":"employer"}]}""")
        `when`(items.forCase(case.id)).thenReturn(
            listOf(
                Item(named, "employment", "employer", "  Synthetic Ltd ", "typed"),
                Item(named, "employment", "gross", "10.00", "typed"),
                Item(blank, "employment", "employer", "   ", "typed"),
                Item(long, "employment", "employer", "y".repeat(120), "typed"),
            ),
        )
        val byId = service.documents(case, owner, token).documents.associateBy { it.documentId }
        byId.getValue(named).label shouldBe "Synthetic Ltd"
        byId.getValue(blank).label shouldBe null
        byId.getValue(long).label shouldBe "y".repeat(80)
    }

    @Test
    fun `when the engine does not answer the list simply has no labels`() {
        val id = UUID.randomUUID()
        `when`(proposals.forCase(case.id)).thenReturn(emptyList())
        `when`(items.documentsForCase(case.id)).thenReturn(listOf(StoredDocument(id, "employment", "typed", t1)))
        `when`(cases.answers(case.id)).thenReturn(emptyMap())
        engine.requiredFails = true
        service
            .documents(case, owner, token)
            .documents
            .single()
            .label shouldBe null
    }

    @Test
    fun `a document of a type the pack does not have is marked as outside the return`() {
        val read = proposal("pending", t1).copy(docType = "invoice")
        val moved = proposal("pending", t2).copy(placedType = "court_letter")
        val listed = proposal("pending", t3).copy(docType = "invoice", placedType = "employment")
        `when`(items.documentsForCase(case.id)).thenReturn(emptyList())
        `when`(proposals.forCase(case.id)).thenReturn(listOf(read, moved, listed))
        `when`(cases.answers(case.id)).thenReturn(emptyMap())
        engine.required = Json.tree("""{"documents":[{"docType":"employment"}]}""")
        val docs = service.documents(case, owner, token).documents
        docs.map { it.outsideReturn } shouldBe listOf(true, true, null)
        docs.map { it.docType } shouldBe listOf("invoice", "employment", "invoice")
        docs.map { it.placedType } shouldBe listOf(null, "court_letter", "employment")
    }

    @Test
    fun `typed over a document kept on its tile with nothing stored is of the type it was kept as`() {
        val p = proposal("discarded", t1).copy(docType = "invoice", placedType = "employment")
        `when`(items.documentsForCase(case.id)).thenReturn(emptyList())
        `when`(proposals.forCase(case.id)).thenReturn(listOf(p))
        `when`(cases.answers(case.id)).thenReturn(emptyMap())
        val doc = service.documents(case, owner, token).documents.single()
        doc.docType shouldBe "employment"
        doc.source shouldBe "TYPED"
    }

    @Test
    fun `a proposal comes with its field definitions, a missing one is 404`() {
        val p = proposal("pending", t1)
        `when`(proposals.find(case.id, p.documentId)).thenReturn(p)
        engine.fieldDefinitions["employment"] = Json.tree("""{"fields":[]}""")
        service.proposal(case, p.documentId, owner, token).fieldDefinitions shouldBe engine.fieldDefinitions["employment"]

        shouldThrow<NotFoundException> { service.proposal(case, UUID.randomUUID(), owner, token) }.code shouldBe "proposal_not_found"
    }

    @Test
    fun `a failed scan has no type so the engine is not asked for fields`() {
        val p = proposal("failed", t1).copy(docType = null)
        `when`(proposals.find(case.id, p.documentId)).thenReturn(p)
        service.proposal(case, p.documentId, owner, token).fieldDefinitions shouldBe null
    }
}
