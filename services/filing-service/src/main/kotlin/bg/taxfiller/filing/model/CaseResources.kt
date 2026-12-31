package bg.taxfiller.filing.model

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

    /** V49: a case its taxpayer deletes; the lock does not apply (409 `case_not_deletable` instead). */
    const val CASE_DELETION = "case.deletion"

    const val CASE_NOT_FOUND = "case_not_found"

    /**
     * Being filed, filed or closed: the case data no longer changes. `awaiting_client_approval` and `approved` are not
     * locked (PV11, journey 13): a write there sends the case back to `in_progress` and voids the approval.
     */
    val LOCKED: Set<CaseStatus> = setOf(CaseStatus.FILING, CaseStatus.FILED, CaseStatus.CLOSED)

    /** As [of], with the tenancy of flag `accountant.taxpayer_access` (AC01), targeted by the case's taxpayer. */
    fun of(
        case: TaxCase,
        type: String,
        flags: FeatureFlags,
    ): Resource = of(case, type, flags.enabled(FeatureFlags.TAXPAYER_ACCESS, case.taxpayerId.toString()))

    /**
     * The case as a [Resource]: its owner is its taxpayer (AC01; a person's own taxpayer has their account id, a managed
     * one is the `sub` of a custodian token). With [tenancy] (flag `accountant.taxpayer_access`) it also carries the
     * case's country and the workspace that holds it, so the decision function applies the custodian relationship and
     * the grant's countries; without, it is as before AC01.
     */
    fun of(
        case: TaxCase,
        type: String = CASE,
        tenancy: Boolean = false,
    ): Resource =
        Resource(
            type = type,
            id = case.id.toString(),
            owner = case.taxpayerId.toString(),
            taxYear = case.taxYear,
            locked = type == CASE && CaseStatus.fromWire(case.status) in LOCKED,
            country = case.country.takeIf { tenancy },
            workspace = case.workspaceId?.takeIf { tenancy }?.toString(),
        )
}
