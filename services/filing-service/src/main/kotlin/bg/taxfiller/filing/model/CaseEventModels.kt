package bg.taxfiller.filing.model

import java.time.Instant
import java.util.UUID

/** Subjects of the outbox events. They sit in the FILING stream (`case.>`), next to the usage events. */
object CaseEventSubjects {
    const val CREATED = "case.created"
    const val STATUS_CHANGED = "case.status_changed"
    const val DATA_ACCESSED = "case.data_accessed"

    /** PV11: a preparer sent the return to the client for approval (notification-service may e-mail the client). */
    const val AWAITING_APPROVAL = "case.awaiting_approval"

    /** PV11: the client approved the return in person (submission-service's later gate; the preparer may be told). */
    const val APPROVED = "case.approved"
}

/**
 * Payload of `case.awaiting_approval` and `case.approved`: whose case, which version was sent or approved and who did
 * it. Ids and the version only: no answers, no amounts, never the note.
 */
data class CaseApprovalStep(
    val eventId: UUID,
    val occurredAt: Instant,
    val caseId: UUID,
    val taxYear: Int,
    val taxpayerId: UUID,
    val version: Int,
    /** Token `act.sub`, else `sub`: the accountant who sent it, or the client who approved. */
    val actorId: UUID,
)

/** Payload of `case.status_changed`. Ids, statuses and the version only: no answers, no amounts. */
data class CaseStatusChanged(
    val eventId: UUID,
    val occurredAt: Instant,
    val caseId: UUID,
    val taxYear: Int,
    val from: String,
    val to: String,
    val version: Int,
    /** Token `act.sub`, else `sub`. */
    val actorId: UUID,
)

/** What a delegate looked at. The wire value is the category in `case.data_accessed`. */
enum class DataCategory(
    val wire: String,
) {
    DETAILS("details"),
    COMPUTATION("computation"),
    DOCUMENTS("documents"),
    ANSWERS("answers"),
}

/** Payload of `case.data_accessed`: who looked at which kind of data. Never a value. */
data class CaseDataAccessed(
    val eventId: UUID,
    val occurredAt: Instant,
    val caseId: UUID,
    val taxYear: Int,
    val taxpayerId: UUID,
    val actorId: UUID,
    val category: String,
)
