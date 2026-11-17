package bg.taxfiller.filing.model

import java.time.Instant
import java.util.UUID

/** Subjects of the outbox events. They sit in the FILING stream (`case.>`), next to the usage events. */
object CaseEventSubjects {
    const val CREATED = "case.created"
    const val STATUS_CHANGED = "case.status_changed"
    const val DATA_ACCESSED = "case.data_accessed"
}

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
