package bg.taxfiller.filing.model

import bg.taxfiller.filing.TaxCase
import bg.taxfiller.security.authz.Resource

/** A case as the shared decision function reads it, and the resource types `@Requires` names for cases. */
object CaseResources {
    /** A case, for reads and data writes: locked once approved or submitted (`case_locked` for writes). */
    const val CASE = "case"

    /**
     * A case whose status is to change. A status change is not a data change, so the lock does not apply: the status
     * machine decides which moves an approved or submitted case allows (409 `illegal_transition`).
     */
    const val CASE_STATUS = "case.status"

    const val CASE_NOT_FOUND = "case_not_found"

    /** Approved or submitted: the case data no longer changes. */
    val LOCKED: Set<CaseStatus> = setOf(CaseStatus.APPROVED, CaseStatus.FILING, CaseStatus.FILED, CaseStatus.CLOSED)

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
