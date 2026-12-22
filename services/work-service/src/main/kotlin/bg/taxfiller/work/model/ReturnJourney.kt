package bg.taxfiller.work.model

import java.time.LocalDate
import java.util.UUID

/** filing-service's case statuses work-service reads (AF57, AF60): from the client's approval on, her answers are locked. */
object CaseStatuses {
    const val AWAITING_CLIENT_APPROVAL = "awaiting_client_approval"
    const val APPROVED = "approved"
    const val FILED = "filed"
    const val SUBMITTED = "submitted"

    /** A case in one of these has its answers locked: the return's sync changes nothing then. */
    val LOCKED = setOf(AWAITING_CLIENT_APPROVAL, APPROVED, FILED, SUBMITTED)
}

/** practice-service's client group statuses work-service reads (AF59): `client` ends the AML hold. */
object ClientStatuses {
    const val CLIENT = "client"
}

/**
 * The status of a return as its client sees it (`GET /v1/portal/returns`, AF59/AF60): `preparing` until the firm sends
 * it to her, `awaiting_approval` while she approves, `approved` once she did and the firm is to file, `filed` after.
 */
object PortalReturnStatus {
    const val PREPARING = "preparing"
    const val AWAITING_APPROVAL = "awaiting_approval"
    const val APPROVED = "approved"
    const val FILED = "filed"

    fun of(jobStatus: String): String =
        when (jobStatus) {
            JobKind.CLIENT_APPROVAL -> AWAITING_APPROVAL
            JobKind.READY -> APPROVED
            JobKind.FILED, JobKind.INVOICED -> FILED
            else -> PREPARING
        }
}

/** What a personal return job made from a signed proposal carries besides the engagement (AF59). */
data class ReturnJobPlan(
    val due: LocalDate?,
    val caseId: UUID?,
    val held: Boolean,
)

/** The notice keys of the return's journey (notification-service's catalogue, AF61). */
object ReturnNoticeKeys {
    const val ITEM_REJECTED = "work.request.item_rejected"
    const val MISSING = "work.request.missing"
    const val ITEM_AVAILABLE = "work.request.item_available"
    const val RETURN_FILED = "work.return.filed"
}
