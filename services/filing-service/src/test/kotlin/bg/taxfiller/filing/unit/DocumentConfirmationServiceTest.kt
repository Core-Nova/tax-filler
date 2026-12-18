package bg.taxfiller.filing.unit

import bg.taxfiller.filing.model.CountryRules
import bg.taxfiller.filing.model.DocumentValues
import bg.taxfiller.filing.model.EngineJurisdiction
import bg.taxfiller.filing.model.FieldCounts
import bg.taxfiller.filing.model.Identifiers
import bg.taxfiller.filing.model.Proposal
import bg.taxfiller.filing.model.UsageMarker
import bg.taxfiller.filing.model.WriteContext
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.ItemRepository
import bg.taxfiller.filing.repository.ProposalRepository
import bg.taxfiller.filing.service.DocumentConfirmationService
import bg.taxfiller.jurisdiction.DetailsSchema
import bg.taxfiller.jurisdiction.FieldProblem
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.time.Instant
import java.util.UUID

class DocumentConfirmationServiceTest {
    private val cases = mock(CaseRepository::class.java)
    private val proposals = mock(ProposalRepository::class.java)
    private val items = mock(ItemRepository::class.java)
    private val engine = StubEngineClient()
    private val usage = RecordingUsage()
    private val rules =
        object : CountryRules {
            override fun schema(jurisdiction: EngineJurisdiction): DetailsSchema = error("not used")

            override fun detailsProblems(
                jurisdiction: EngineJurisdiction,
                details: Map<String, Any?>,
            ): List<FieldProblem> = error("not used")

            override fun identifiers(jurisdiction: EngineJurisdiction): Identifiers = ToyIdentifiers()
        }
    private val service = DocumentConfirmationService(cases, proposals, items, engine, usage, rules)
    private val case = aCase()
    private val principal = ownerOf(case)
    private val actor = UUID.fromString(principal.auditActor)
    private val docId = UUID.randomUUID()

    private val spec =
        Json.tree(
            """{"fields":[
                 {"key":"employer","type":"text","required":true},
                 {"key":"gross","type":"money","required":true},
                 {"key":"kind","type":"choice","options":[{"value":"main"},{"value":"side"}]},
                 {"key":"eik","type":"eik"}]}""",
        )

    private fun write(ifMatch: String? = null) = WriteContext(principal, "synthetic-token", ifMatch)

    private fun proposal(
        status: String = "pending",
        docType: String? = "employment",
    ) = Proposal(
        docId,
        case.id,
        docType,
        Json.tree("""[{"key":"gross","type":"money","value":"100.5"}]"""),
        null,
        Instant.EPOCH,
        status,
        Json.tree("[]"),
    )

    private fun ready(proposal: Proposal? = proposal()) {
        `when`(proposals.find(case.id, docId)).thenReturn(proposal)
        engine.fieldDefinitions["employment"] = spec
        `when`(cases.bumpVersion(case.id, null, actor)).thenReturn(4)
        `when`(cases.find(case.id)).thenReturn(case.copy(version = 4))
    }

    private fun codeOf(block: () -> Unit) = shouldThrow<ProblemException> { block() }.code

    @Test
    fun `confirming stores the checked values, closes the proposal and counts the corrections`() {
        ready()
        `when`(cases.claimFirst(case.id, UsageMarker.DOCUMENTS_STARTED)).thenReturn(true)
        val entry =
            service.confirm(
                case,
                docId,
                mapOf("employer" to "  Synthetic Ltd ", "gross" to "100.50", "kind" to "main", "eik" to "123 456 789"),
                write(),
            )
        entry.document.values shouldBe
            mapOf("employer" to "Synthetic Ltd", "gross" to "100.50", "kind" to "main", "eik" to "123456789")
        entry.document.source shouldBe docId.toString()
        entry.case.version shouldBe 4
        verify(items).replaceForDocument(case.id, entry.document, actor)
        verify(proposals).setStatus(docId, "confirmed")
        usage.documentsStarted shouldBe listOf(case.id)
        usage.confirmed.single().third shouldBe FieldCounts(4, 3)
    }

    @Test
    fun `the documents-started event is not repeated`() {
        ready()
        `when`(cases.claimFirst(case.id, UsageMarker.DOCUMENTS_STARTED)).thenReturn(false)
        service.confirm(case, docId, mapOf("employer" to "A", "gross" to "1"), write())
        usage.documentsStarted shouldBe emptyList()
    }

    @Test
    fun `a missing proposal is 404 and one that is not pending is 409`() {
        ready(null)
        shouldThrow<NotFoundException> { service.confirm(case, docId, emptyMap(), write()) }.code shouldBe "proposal_not_found"
        ready(proposal("confirmed"))
        shouldThrow<ConflictException> { service.confirm(case, docId, emptyMap(), write()) }.code shouldBe "proposal_already_confirmed"
        ready(proposal("failed"))
        shouldThrow<ConflictException> { service.confirm(case, docId, emptyMap(), write()) }.code shouldBe "proposal_not_confirmable"
        ready(proposal("pending", docType = null))
        shouldThrow<ConflictException> { service.confirm(case, docId, emptyMap(), write()) }.code shouldBe "proposal_not_confirmable"
    }

    @Test
    fun `an unknown document type is 400`() {
        ready()
        engine.fieldDefinitions.clear()
        codeOf { service.confirm(case, docId, emptyMap(), write()) } shouldBe "unknown_document_type"
    }

    @Test
    fun `an unknown key, a bad value and a missing required field are 400 with the field key as detail`() {
        ready()
        val unknown = shouldThrow<ProblemException> { service.confirm(case, docId, mapOf("nope" to "x"), write()) }
        unknown.code shouldBe "unknown_field"
        unknown.detail shouldBe "nope"

        val badMoney = shouldThrow<ProblemException> { service.confirm(case, docId, mapOf("employer" to "A", "gross" to "1,5"), write()) }
        badMoney.code shouldBe "invalid_money"
        badMoney.detail shouldBe "gross"

        val badChoice = shouldThrow<ProblemException> { service.confirm(case, docId, mapOf("kind" to "other"), write()) }
        badChoice.code shouldBe "invalid_choice"

        val badEik = shouldThrow<ProblemException> { service.confirm(case, docId, mapOf("eik" to "12"), write()) }
        badEik.code shouldBe "invalid_eik"

        val missing = shouldThrow<ProblemException> { service.confirm(case, docId, mapOf("employer" to "A"), write()) }
        missing.code shouldBe "required"
        missing.detail shouldBe "gross"
        missing.status.value() shouldBe 400
        verify(items, never()).replaceForDocument(case.id, DocumentValues(docId, "employment", docId.toString(), emptyMap()), actor)
    }

    @Test
    fun `a blank optional value is skipped and a blank required one is missing`() {
        ready()
        val entry = service.confirm(case, docId, mapOf("employer" to "A", "gross" to "2", "kind" to "  ", "eik" to null), write())
        entry.document.values.keys shouldBe setOf("employer", "gross")
        codeOf { service.confirm(case, docId, mapOf("employer" to " ", "gross" to "2"), write()) } shouldBe "required"
    }

    @Test
    fun `a stale version is 409 case_changed and the proposal stays open`() {
        ready()
        `when`(cases.bumpVersion(case.id, 2, actor)).thenReturn(null)
        shouldThrow<ConflictException> {
            service.confirm(case, docId, mapOf("employer" to "A", "gross" to "1"), write(ifMatch = "\"2\""))
        }.code shouldBe "case_changed"
        verify(proposals, never()).setStatus(docId, "confirmed")
    }

    @Test
    fun `typed values store with the typed source and set a waiting proposal aside`() {
        ready()
        val entry = service.manual(case, docId, "employment", mapOf("employer" to "A", "gross" to "9"), write())
        entry.document.source shouldBe "typed"
        verify(proposals).setStatus(docId, "discarded")
        verify(items).replaceForDocument(case.id, entry.document, actor)
    }

    @Test
    fun `typed values for a document that has no proposal leave proposals alone`() {
        ready(null)
        service.manual(case, docId, "employment", mapOf("employer" to "A", "gross" to "9"), write())
        verify(proposals, never()).setStatus(docId, "discarded")
    }

    @Test
    fun `typed values over a confirmed proposal are 409`() {
        ready(proposal("confirmed"))
        shouldThrow<ConflictException> { service.manual(case, docId, "employment", emptyMap(), write()) }
            .code shouldBe "proposal_already_confirmed"
    }

    @Test
    fun `typed values for an unknown type or with a bad value are 400`() {
        ready(null)
        codeOf { service.manual(case, docId, "ghost", emptyMap(), write()) } shouldBe "unknown_document_type"
        codeOf { service.manual(case, docId, "employment", mapOf("employer" to "A", "gross" to "x"), write()) } shouldBe "invalid_money"
    }

    @Test
    fun `typed values with a quoted If-Match pass the number on and a non-number means no check`() {
        ready(null)
        `when`(cases.bumpVersion(case.id, 7, actor)).thenReturn(8)
        service.manual(case, docId, "employment", mapOf("employer" to "A", "gross" to "9"), write(ifMatch = "\"7\""))
        verify(cases).bumpVersion(case.id, 7, actor)
        service.manual(case, docId, "employment", mapOf("employer" to "A", "gross" to "9"), write(ifMatch = "W/abc"))
        verify(cases).bumpVersion(case.id, null, actor)
    }
}
