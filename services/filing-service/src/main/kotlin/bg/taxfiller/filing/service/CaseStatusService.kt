package bg.taxfiller.filing.service

import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.CaseTransitions
import bg.taxfiller.filing.model.PreparedReturns
import bg.taxfiller.filing.model.StatusChange
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.ComputationRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

/**
 * Moves a case along the status machine on request (`POST /v1/cases/{id}/transitions`). A transition is not a data
 * change: the case version stays as it is, so a reviewed version keeps its number through `ready_for_review`,
 * `prepared`, `awaiting_client_approval` and `approved`. The automatic drop back to `in_progress` lives in the data
 * writes ([CaseRepository.saveAnswer], [CaseRepository.bumpVersion]), which do bump the version.
 *
 * Filed (PV20): the taxpayer in person (`filing.submit`) marks a prepared or approved return filed once they filed it
 * with the NRA; from then on its data is frozen and a change is a corrective return ([CorrectionService]).
 *
 * Client approval (PV11): a preparer (`filing.prepare`, an accountant's delegate token included) sends a complete case
 * to the client; only the client in person (`filing.approve`) approves it or sends it back with a note.
 *
 * Paid plans (V40): the move to `prepared` (the BFF makes it once submission-service stored the PDF of the reviewed
 * version) is recorded for billing-service through [PreparedReturns] in the same transaction; billing is told after
 * the commit, so it never fails or delays the move.
 */
@Service
class CaseStatusService(
    private val access: CaseAccessService,
    private val cases: CaseRepository,
    private val missing: MissingService,
    private val events: CaseEventRecorder,
    private val clock: Clock,
    private val computations: ComputationRepository,
    private val preparedReturns: PreparedReturns,
) {
    @Transactional
    fun transition(
        change: StatusChange,
        principal: Principal,
        bearerToken: String,
    ): TaxCase {
        val to = CaseStatus.fromWire(change.target) ?: throw ProblemException(HttpStatus.BAD_REQUEST, "unknown_status", "Unknown status")
        val note = noteOf(change.note)
        val case = access.authorizeStatusChange(change.caseId, principal, Permission.CASE_WRITE)
        requireVersion(case, change.expectedVersion)
        val from = requireEndpointTransition(case.status, to)
        // sending to the client, approving, sending back and abandoning each need their own permission (some in person)
        CaseTransitions.permissionFor(from, to)?.let { access.requireStatusChange(case, principal, it) }
        val sendBack = CaseTransitions.isSendBack(from, to)
        if (note != null && !sendBack) throw invalidNote("a note goes only with sending a return back")
        val checkedVersion = requireCompleteWhenNeeded(case, to, principal, bearerToken)

        val locked = cases.lockForUpdate(change.caseId) ?: throw NotFoundException("case_not_found")
        requireVersion(locked, change.expectedVersion)
        if (checkedVersion != null && locked.version != checkedVersion) throw caseChanged()
        val current = requireEndpointTransition(locked.status, to)
        if (current != from) throw caseChanged()
        requireStoredComputationWhenFiled(locked, to)
        requireValidDetailsWhenPrepared(locked, to)
        if (!cases.setStatus(change.caseId, from, to, note)) throw caseChanged()
        val actor = UUID.fromString(principal.auditActor)
        events.statusChanged(locked, from, to, locked.version, actor)
        cases.recordStatus(locked.id, from, to, locked.version, actor)
        events.approvalStep(locked, to, locked.version, actor)
        cases.markApproval(locked.id, to, actor, clock.instant())
        if (to == CaseStatus.PREPARED) preparedReturns.prepared(locked, clock.instant())
        return cases.find(locked.id)!!
    }

    /** A blank note is no note; a longer one than [StatusChange.NOTE_MAX] is 400 `validation_failed`. */
    private fun noteOf(raw: String?): String? {
        val note = raw?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        if (note.length > StatusChange.NOTE_MAX) throw invalidNote("note longer than ${StatusChange.NOTE_MAX} characters")
        return note
    }

    /**
     * `in_progress` to `ready_for_review`, and sending to the client, need an empty missing list; returns the version it
     * was checked on.
     */
    private fun requireCompleteWhenNeeded(
        case: TaxCase,
        to: CaseStatus,
        principal: Principal,
        bearerToken: String,
    ): Int? {
        if (to != CaseStatus.READY_FOR_REVIEW && to != CaseStatus.AWAITING_CLIENT_APPROVAL) return null
        val result = missing.forCase(case.id, principal, bearerToken)
        if (result.missing.isNotEmpty()) throw notComplete(result.missing.firstNotNullOfOrNull { it.problemCode })
        return result.case.version
    }

    /**
     * A return reviewed before its stored details were checked again must not become prepared: 409 `case_not_complete`
     * with the problem's code as `reason`.
     */
    private fun requireValidDetailsWhenPrepared(
        case: TaxCase,
        to: CaseStatus,
    ) {
        if (to != CaseStatus.PREPARED) return
        missing.toCorrect(case).firstOrNull()?.let { throw notComplete(it.code) }
    }

    private fun notComplete(reason: String?): ProblemException {
        val title = "The return still has missing items"
        if (reason == null) return ConflictException("case_not_complete", title)
        return ProblemException(HttpStatus.CONFLICT, "case_not_complete", title, extensions = mapOf("reason" to reason))
    }

    /**
     * PV20: a return is marked filed only with the result stored for its version (the one the person reviewed), so the
     * frozen return always reads the same numbers; else 409 `computation_missing` (open the review first).
     */
    private fun requireStoredComputationWhenFiled(
        case: TaxCase,
        to: CaseStatus,
    ) {
        if (to != CaseStatus.FILED || computations.find(case.id, case.version) != null) return
        throw ConflictException("computation_missing", "Review the calculation before marking the return filed")
    }

    private fun requireVersion(
        case: TaxCase,
        expected: Int?,
    ) {
        if (expected != null && case.version != expected) throw caseChanged()
    }

    /**
     * The current status when the endpoint may move it to [to]; a pair outside the endpoint's table, including "to the
     * status it already has", is 409 `illegal_transition`.
     */
    private fun requireEndpointTransition(
        currentStatus: String,
        to: CaseStatus,
    ): CaseStatus {
        val from = CaseStatus.fromWire(currentStatus)
        if (from == null || !CaseTransitions.isViaEndpoint(from, to)) {
            throw ProblemException(
                HttpStatus.CONFLICT,
                "illegal_transition",
                "This status change is not allowed",
                "from=$currentStatus to=${to.wire}",
            )
        }
        return from
    }

    private fun invalidNote(detail: String) = ProblemException(HttpStatus.BAD_REQUEST, "validation_failed", "Invalid note", detail)

    private fun caseChanged() = ConflictException("case_changed", "Someone else changed this return")
}
