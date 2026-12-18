package bg.taxfiller.filing.unit

import bg.taxfiller.filing.dto.LinkDecisionRequest
import bg.taxfiller.filing.mapper.ApprovalLinkMapper
import bg.taxfiller.filing.mapper.CaseVersionMapper
import bg.taxfiller.filing.mapper.ExportMapper
import bg.taxfiller.filing.model.ActorRole
import bg.taxfiller.filing.model.AnswerDiff
import bg.taxfiller.filing.model.ApprovalMark
import bg.taxfiller.filing.model.CaseExport
import bg.taxfiller.filing.model.CaseTimeline
import bg.taxfiller.filing.model.ChangeType
import bg.taxfiller.filing.model.DocumentExport
import bg.taxfiller.filing.model.FormRowDiff
import bg.taxfiller.filing.model.HistoryKind
import bg.taxfiller.filing.model.LinkCaseView
import bg.taxfiller.filing.model.LinkDecisionKind
import bg.taxfiller.filing.model.RestoreOutcome
import bg.taxfiller.filing.model.SavedOutcome
import bg.taxfiller.filing.model.StoredComputation
import bg.taxfiller.filing.model.TaxpayerDetails
import bg.taxfiller.filing.model.TimelineEntry
import bg.taxfiller.filing.model.VersionComparison
import bg.taxfiller.web.ProblemException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

/** History, compare, restore, approval link and export: model to wire shape, no values invented or dropped. */
class VersionAndLinkMappersTest {
    private val at = Instant.parse("2027-03-01T10:00:00Z")

    @Test
    fun `a timeline keeps its order and writes kinds and roles as wire values`() {
        val entries =
            listOf(
                TimelineEntry(1, HistoryKind.ANSWER_SET, at, 2, "q1", ActorRole.OWNER),
                TimelineEntry(2, HistoryKind.STATUS_CHANGED, at, 2, "status", ActorRole.DELEGATE, "in_progress", "ready_for_review"),
            )
        val dto = CaseVersionMapper.toDto(CaseTimeline(2, false, entries))
        dto.caseVersion shouldBe 2
        dto.complete shouldBe false
        dto.entries.map { it.kind } shouldBe listOf("answer_set", "status_changed")
        dto.entries.map { it.actorRole } shouldBe listOf("owner", "delegate")
        dto.entries.last().statusFrom shouldBe "in_progress"
        dto.entries.last().statusTo shouldBe "ready_for_review"
    }

    @Test
    fun `a comparison keeps answer and form row diffs and tells which versions have no result`() {
        val diff = AnswerDiff("q", ChangeType.CHANGED, Json.tree("1"), Json.tree("2"))
        val row = FormRowDiff("main.1", Json.tree("""{"en":"Income"}"""), ChangeType.ADDED, null, "5.00")
        val full = CaseVersionMapper.toDto(VersionComparison(1, 3, true, listOf(diff), listOf(row), emptyList()))
        full.answers.single().change shouldBe "changed"
        full.formRows?.single()?.change shouldBe "added"
        full.formRows?.single()?.after shouldBe "5.00"

        val partial = CaseVersionMapper.toDto(VersionComparison(1, 3, false, emptyList(), null, listOf(1)))
        partial.formRows shouldBe null
        partial.versionsWithoutComputation shouldBe listOf(1)
        partial.complete shouldBe false
    }

    @Test
    fun `a restore maps with the case after it`() {
        val case = aCase(version = 8)
        val dto = CaseVersionMapper.toDto(RestoreOutcome(case, 5, 2))
        dto.fromVersion shouldBe 5
        dto.changed shouldBe 2
        dto.case.version shouldBe 8
    }

    @Test
    fun `a decision is read from its wire value and an unknown one is 400 validation_failed`() {
        ApprovalLinkMapper.toModel(LinkDecisionRequest("approve", null)).kind shouldBe LinkDecisionKind.APPROVE
        ApprovalLinkMapper.toModel(LinkDecisionRequest("decline", "too high")).reason shouldBe "too high"
        val e = shouldThrow<ProblemException> { ApprovalLinkMapper.toModel(LinkDecisionRequest("maybe", null)) }
        e.code shouldBe "validation_failed"
        e.status.value() shouldBe 400
        shouldThrow<ProblemException> { ApprovalLinkMapper.toModel(LinkDecisionRequest(null, null)) }
    }

    @Test
    fun `the link page shows the headline of the stored result and the main form rows only`() {
        val prepared = UUID.randomUUID()
        val case = aCase().copy(prepared = ApprovalMark(UUID.randomUUID(), at))
        val result =
            Json.tree(
                """{"totalBase":"1000.00","taxableBase":"900.00",
                    "tax":{"due":"90.00","withheld":"50.00","credits":null,"advancePaid":"0.00","result":"40.00"},
                    "formRows":[{"code":"main.1"},{"code":"appendix_5.2"},{"code":"main.7"},{"nocode":1}]}""",
            )
        val stored = StoredComputation(case.id, case.version, "2026.1", null, at, result)
        val dto = ApprovalLinkMapper.toResponse(LinkCaseView(case, stored, prepared))
        dto.preparedAt shouldBe at.toString()
        dto.preparationId shouldBe prepared.toString()
        dto.result?.totalBase shouldBe "1000.00"
        dto.result?.taxDue shouldBe "90.00"
        dto.result?.credits shouldBe null
        dto.result?.result shouldBe "40.00"
        dto.formRows.map { it["code"].asText() } shouldBe listOf("main.1", "main.7")
    }

    @Test
    fun `a case without a stored result shows no headline and no rows`() {
        val dto = ApprovalLinkMapper.toResponse(LinkCaseView(aCase(), null, null))
        dto.result shouldBe null
        dto.formRows shouldBe emptyList()
        dto.preparedAt shouldBe null
        dto.preparationId shouldBe null
    }

    @Test
    fun `a decision response names the decision and the case status`() {
        val case = aCase(version = 4)
        val dto = ApprovalLinkMapper.toResponse(case, LinkDecisionKind.DECLINE)
        dto.decision shouldBe "decline"
        dto.version shouldBe 4
        dto.status shouldBe "in_progress"
    }

    @Test
    fun `an export carries everything stored for the owner, nothing masked`() {
        val case = aCase().copy(outcome = SavedOutcome("o", "noReturn", "q1", "1"))
        val doc = DocumentExport(UUID.randomUUID(), "employment", "typed", at, mapOf("gross" to "10.00"))
        val details = TaxpayerDetails(firstName = "Ana", egn = "1234567890", iban = "XX00 SYNTHETIC")
        val computation = StoredComputation(case.id, case.version, "2026.1", null, at, Json.tree("""{"tax":{}}"""))
        val dto = ExportMapper().toDto(listOf(CaseExport(case, mapOf("q" to "a"), details, listOf(doc), computation)))
        val c = dto.cases.single()
        c.answers shouldBe mapOf("q" to "a")
        c.outcome?.key shouldBe "o"
        c.details?.egn shouldBe "1234567890"
        c.details?.iban shouldBe "XX00 SYNTHETIC"
        c.documents.single().fields shouldBe mapOf("gross" to "10.00")
        c.computation?.caseVersion shouldBe case.version
    }

    @Test
    fun `an export of a case with nothing but the case maps with empty parts`() {
        val c = ExportMapper().toDto(CaseExport(aCase(), emptyMap(), null, emptyList(), null))
        c.details shouldBe null
        c.computation shouldBe null
        c.outcome shouldBe null
        c.documents shouldBe emptyList()
    }
}
