package bg.taxfiller.filing.service

import bg.taxfiller.filing.CaseRepository
import bg.taxfiller.filing.TaxCase
import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.CaseTransitions
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/**
 * Moves a case along the status machine on request (`POST /cases/{id}/transitions`). A transition is not a data
 * change: the case version stays as it is, so a reviewed version keeps its number through `ready_for_review`
 * and `prepared`. The automatic drop back to `in_progress` lives in the data writes ([CaseRepository.saveAnswer],
 * [CaseRepository.bumpVersion]), which do bump the version.
 */
@Service
class CaseStatusService(
    private val access: CaseAccessService,
    private val cases: CaseRepository,
    private val missing: MissingService,
    private val events: CaseEventRecorder,
) {
    @Transactional
    fun transition(
        id: UUID,
        target: String?,
        expectedVersion: Int?,
        principal: Principal,
        bearerToken: String,
    ): TaxCase {
        val to = CaseStatus.fromWire(target) ?: throw ProblemException(HttpStatus.BAD_REQUEST, "unknown_status", "Unknown status")
        val case = access.authorizeStatusChange(id, principal, Permission.CASE_WRITE)
        // abandoning is the taxpayer's own decision: `case.manage` is in-person (a delegate gets owner_in_person_required)
        if (to == CaseStatus.ABANDONED) access.require(case, principal, Permission.CASE_MANAGE)
        requireVersion(case, expectedVersion)
        requireEndpointTransition(case.status, to)
        val checkedVersion = requireCompleteWhenNeeded(case, to, principal, bearerToken)

        val locked = cases.lockForUpdate(id) ?: throw NotFoundException("case_not_found")
        requireVersion(locked, expectedVersion)
        if (checkedVersion != null && locked.version != checkedVersion) throw caseChanged()
        requireEndpointTransition(locked.status, to)
        val from = CaseStatus.fromWire(locked.status)!!
        if (!cases.setStatus(id, from, to)) throw caseChanged()
        events.statusChanged(locked, from, to, locked.version, UUID.fromString(principal.auditActor))
        return locked.copy(status = to.wire)
    }

    /** `in_progress` to `ready_for_review` needs an empty missing list; returns the version it was checked on. */
    private fun requireCompleteWhenNeeded(
        case: TaxCase,
        to: CaseStatus,
        principal: Principal,
        bearerToken: String,
    ): Int? {
        if (to != CaseStatus.READY_FOR_REVIEW) return null
        val result = missing.forCase(case.id, principal, bearerToken)
        if (result.missing.isNotEmpty()) throw ConflictException("case_not_complete", "The return still has missing items")
        return result.case.version
    }

    private fun requireVersion(
        case: TaxCase,
        expected: Int?,
    ) {
        if (expected != null && case.version != expected) throw caseChanged()
    }

    /** A pair outside the endpoint's table, including "to the status it already has", is 409 `illegal_transition`. */
    private fun requireEndpointTransition(
        currentStatus: String,
        to: CaseStatus,
    ) {
        val from = CaseStatus.fromWire(currentStatus)
        if (from == null || !CaseTransitions.isViaEndpoint(from, to)) {
            throw ProblemException(
                HttpStatus.CONFLICT,
                "illegal_transition",
                "This status change is not allowed",
                "from=$currentStatus to=${to.wire}",
            )
        }
    }

    private fun caseChanged() = ConflictException("case_changed", "Someone else changed this return")
}
