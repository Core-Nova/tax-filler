package bg.taxfiller.filing.model

import bg.taxfiller.filing.TaxCase
import bg.taxfiller.security.authz.Resource

/** A case as the shared decision function reads it, and the resource types `@Requires` names for cases. */
object CaseResources {
    /** A case, for reads and data writes: locked once it is being filed (`case_locked` for writes). */
    const val CASE = "case"

    /**
     * A case whose status is to change. A status change is not a data change, so the lock does not apply: the status
     * machine decides which moves a case being filed or filed allows (409 `illegal_transition`).
     */
    const val CASE_STATUS = "case.status"

    const val CASE_NOT_FOUND = "case_not_found"

    /**
     * Being filed, filed or closed: the case data no longer changes. `awaiting_client_approval` and `approved` are not
     * locked (PV11, journey 13): a write there sends the case back to `in_progress` and voids the approval.
     */
    val LOCKED: Set<CaseStatus> = setOf(CaseStatus.FILING, CaseStatus.FILED, CaseStatus.CLOSED)

    fun of(
        case: TaxCase,
        type: String = CASE,
    ): Resource =
        Resource(
            type = type,
            id = case.id.toString(),
            owner = case.taxpayerId.toString(),
            taxYear = case.taxYear,
            locked = type == CASE && CaseStatus.fromWire(case.status) in LOCKED,
        )
}
