package bg.taxfiller.filing.unit

import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.MissingEntry
import bg.taxfiller.filing.model.MissingResult
import bg.taxfiller.filing.model.PreparedReturns
import bg.taxfiller.filing.model.StatusChange
import bg.taxfiller.filing.model.StoredComputation
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.ComputationRepository
import bg.taxfiller.filing.service.CaseAccessService
import bg.taxfiller.filing.service.CaseStatusService
import bg.taxfiller.filing.service.MissingService
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.ProblemException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** The transition endpoint's rules, with the access check, the repositories and the missing list stood in for. */
class CaseStatusServiceTest {
    private val access = mock(CaseAccessService::class.java)
    private val cases = mock(CaseRepository::class.java)
    private val missing = mock(MissingService::class.java)
    private val computations = mock(ComputationRepository::class.java)
    private val events = RecordingEvents()
    private val now = Instant.parse("2027-03-01T09:00:00Z")
    private val prepared = mutableListOf<UUID>()
    private val preparedReturns = PreparedReturns { case, _ -> prepared.add(case.id) }
    private val service =
        CaseStatusService(access, cases, missing, events, Clock.fixed(now, ZoneOffset.UTC), computations, preparedReturns)
    private val token = "synthetic-token"

    private fun given(
        from: CaseStatus,
        version: Int = 3,
    ): TaxCase {
        val case = aCase(status = from, version = version)
        `when`(access.authorizeStatusChange(case.id, ownerOf(case), Permission.CASE_WRITE)).thenReturn(case)
        `when`(cases.lockForUpdate(case.id)).thenReturn(case)
        `when`(cases.setStatus(case.id, from, CaseStatus.READY_FOR_REVIEW, null)).thenReturn(true)
        `when`(cases.find(case.id)).thenReturn(case)
        return case
    }

    private fun complete(case: TaxCase) =
        `when`(missing.forCase(case.id, ownerOf(case), token)).thenReturn(MissingResult(case, "EUR", emptyList()))

    @Test
    fun `V40 only the move to prepared is recorded for paid plans`() {
        val case = given(CaseStatus.READY_FOR_REVIEW)
        `when`(cases.setStatus(case.id, CaseStatus.READY_FOR_REVIEW, CaseStatus.PREPARED, null)).thenReturn(true)
        service.transition(StatusChange(case.id, "prepared"), ownerOf(case), token)
        prepared shouldBe listOf(case.id)

        val other = given(CaseStatus.IN_PROGRESS)
        complete(other)
        service.transition(StatusChange(other.id, "ready_for_review"), ownerOf(other), token)
        prepared shouldBe listOf(case.id)
    }

    @Test
    fun `an unknown target is 400 unknown_status`() {
        val case = given(CaseStatus.IN_PROGRESS)
        val e = shouldThrow<ProblemException> { service.transition(StatusChange(case.id, "teleport"), ownerOf(case), token) }
        e.code shouldBe "unknown_status"
        e.status.value() shouldBe 400
    }

    @Test
    fun `a missing target is 400 unknown_status`() {
        val case = given(CaseStatus.IN_PROGRESS)
        shouldThrow<ProblemException> { service.transition(StatusChange(case.id, null), ownerOf(case), token) }.code shouldBe
            "unknown_status"
    }

    @Test
    fun `a move outside the endpoint table is 409 illegal_transition`() {
        val case = given(CaseStatus.IN_PROGRESS)
        val e = shouldThrow<ProblemException> { service.transition(StatusChange(case.id, "approved"), ownerOf(case), token) }
        e.code shouldBe "illegal_transition"
        e.status.value() shouldBe 409
        e.detail shouldBe "from=in_progress to=approved"
    }

    @Test
    fun `a return to the status it has is refused`() {
        val case = given(CaseStatus.IN_PROGRESS)
        shouldThrow<ProblemException> { service.transition(StatusChange(case.id, "in_progress"), ownerOf(case), token) }
            .code shouldBe "illegal_transition"
    }

    @Test
    fun `a filed or abandoned return has no way out`() {
        listOf(CaseStatus.FILED, CaseStatus.CLOSED, CaseStatus.ABANDONED, CaseStatus.FILING).forEach { from ->
            val case = given(from)
            CaseStatus.entries.forEach { to ->
                shouldThrow<ProblemException> { service.transition(StatusChange(case.id, to.wire), ownerOf(case), token) }
                    .code shouldBe "illegal_transition"
            }
        }
    }

    @Test
    fun `a stale expected version is 409 case_changed before anything is locked`() {
        val case = given(CaseStatus.IN_PROGRESS, version = 5)
        shouldThrow<ConflictException> {
            service.transition(StatusChange(case.id, "ready_for_review", expectedVersion = 4), ownerOf(case), token)
        }.code shouldBe "case_changed"
        verify(cases, never()).lockForUpdate(case.id)
    }

    @Test
    fun `a note longer than 500 characters is refused, a blank one is no note`() {
        val case = given(CaseStatus.AWAITING_CLIENT_APPROVAL)
        val tooLong = StatusChange(case.id, "in_progress", note = "x".repeat(StatusChange.NOTE_MAX + 1))
        shouldThrow<ProblemException> { service.transition(tooLong, ownerOf(case), token) }.code shouldBe "validation_failed"

        val ok = given(CaseStatus.IN_PROGRESS)
        complete(ok)
        service.transition(StatusChange(ok.id, "ready_for_review", note = "   "), ownerOf(ok), token)
        verify(cases).setStatus(ok.id, CaseStatus.IN_PROGRESS, CaseStatus.READY_FOR_REVIEW, null)
    }

    @Test
    fun `a note goes only with sending a return back`() {
        val case = given(CaseStatus.IN_PROGRESS)
        complete(case)
        val e =
            shouldThrow<ProblemException> {
                service.transition(StatusChange(case.id, "ready_for_review", note = "please check"), ownerOf(case), token)
            }
        e.code shouldBe "validation_failed"
        verify(cases, never()).setStatus(case.id, CaseStatus.IN_PROGRESS, CaseStatus.READY_FOR_REVIEW, "please check")
    }

    @Test
    fun `a return with missing items cannot be marked ready or sent to the client`() {
        val case = given(CaseStatus.IN_PROGRESS)
        val entry = mock(MissingEntry::class.java)
        `when`(missing.forCase(case.id, ownerOf(case), token)).thenReturn(MissingResult(case, "EUR", listOf(entry)))
        shouldThrow<ConflictException> { service.transition(StatusChange(case.id, "ready_for_review"), ownerOf(case), token) }
            .code shouldBe "case_not_complete"
        verify(cases, never()).lockForUpdate(case.id)
    }

    @Test
    fun `a change of the case between the completeness check and the lock is 409`() {
        val case = given(CaseStatus.IN_PROGRESS, version = 3)
        `when`(missing.forCase(case.id, ownerOf(case), token)).thenReturn(MissingResult(case.copy(version = 2), "EUR", emptyList()))
        shouldThrow<ConflictException> { service.transition(StatusChange(case.id, "ready_for_review"), ownerOf(case), token) }
            .code shouldBe "case_changed"
    }

    @Test
    fun `a status that moved under the caller is 409 and a lost update of the row is 409`() {
        val case = given(CaseStatus.IN_PROGRESS)
        complete(case)
        `when`(cases.lockForUpdate(case.id)).thenReturn(case.copy(status = CaseStatus.ABANDONED.wire))
        shouldThrow<ProblemException> { service.transition(StatusChange(case.id, "ready_for_review"), ownerOf(case), token) }
            .code shouldBe "illegal_transition"

        `when`(cases.lockForUpdate(case.id)).thenReturn(case.copy(status = CaseStatus.READY_FOR_REVIEW.wire))
        shouldThrow<ProblemException> { service.transition(StatusChange(case.id, "abandoned"), ownerOf(case), token) }
        `when`(cases.lockForUpdate(case.id)).thenReturn(case)
        `when`(cases.setStatus(case.id, CaseStatus.IN_PROGRESS, CaseStatus.READY_FOR_REVIEW, null)).thenReturn(false)
        shouldThrow<ConflictException> { service.transition(StatusChange(case.id, "ready_for_review"), ownerOf(case), token) }
            .code shouldBe "case_changed"
        events.statusMoves.size shouldBe 0
    }

    @Test
    fun `a good move keeps the version, announces itself and marks the approval step`() {
        val case = given(CaseStatus.IN_PROGRESS)
        complete(case)
        val actor = UUID.fromString(ownerOf(case).auditActor)
        val after = service.transition(StatusChange(case.id, "ready_for_review", expectedVersion = 3), ownerOf(case), token)
        after.version shouldBe 3
        events.statusMoves shouldBe listOf(CaseStatus.IN_PROGRESS to CaseStatus.READY_FOR_REVIEW)
        events.approvalSteps shouldBe listOf(CaseStatus.READY_FOR_REVIEW)
        verify(cases).recordStatus(case.id, CaseStatus.IN_PROGRESS, CaseStatus.READY_FOR_REVIEW, 3, actor)
        verify(cases).markApproval(case.id, CaseStatus.READY_FOR_REVIEW, actor, now)
    }

    @Test
    fun `sending to the client needs the prepare permission on top of case write`() {
        val case = given(CaseStatus.READY_FOR_REVIEW)
        complete(case)
        `when`(cases.setStatus(case.id, CaseStatus.READY_FOR_REVIEW, CaseStatus.AWAITING_CLIENT_APPROVAL, null)).thenReturn(true)
        service.transition(StatusChange(case.id, "awaiting_client_approval"), ownerOf(case), token)
        verify(access).requireStatusChange(case, ownerOf(case), Permission.FILING_PREPARE)
    }

    @Test
    fun `the client sends a return back with a trimmed note and needs the approve permission`() {
        val case = given(CaseStatus.AWAITING_CLIENT_APPROVAL)
        `when`(cases.setStatus(case.id, CaseStatus.AWAITING_CLIENT_APPROVAL, CaseStatus.IN_PROGRESS, "fix the rent")).thenReturn(true)
        service.transition(StatusChange(case.id, "in_progress", note = "  fix the rent "), ownerOf(case), token)
        verify(access).requireStatusChange(case, ownerOf(case), Permission.FILING_APPROVE)
        events.statusMoves shouldBe listOf(CaseStatus.AWAITING_CLIENT_APPROVAL to CaseStatus.IN_PROGRESS)
    }

    @Test
    fun `marking filed needs the result stored for exactly this version`() {
        val case = given(CaseStatus.PREPARED, version = 6)
        `when`(cases.setStatus(case.id, CaseStatus.PREPARED, CaseStatus.FILED, null)).thenReturn(true)
        `when`(computations.find(case.id, 6)).thenReturn(null)
        shouldThrow<ConflictException> { service.transition(StatusChange(case.id, "filed"), ownerOf(case), token) }
            .code shouldBe "computation_missing"
        verify(cases, never()).setStatus(case.id, CaseStatus.PREPARED, CaseStatus.FILED, null)

        `when`(computations.find(case.id, 6)).thenReturn(mock(StoredComputation::class.java))
        service.transition(StatusChange(case.id, "filed"), ownerOf(case), token)
        verify(access, org.mockito.Mockito.times(2)).requireStatusChange(case, ownerOf(case), Permission.FILING_SUBMIT)
        events.statusMoves shouldBe listOf(CaseStatus.PREPARED to CaseStatus.FILED)
    }
}
