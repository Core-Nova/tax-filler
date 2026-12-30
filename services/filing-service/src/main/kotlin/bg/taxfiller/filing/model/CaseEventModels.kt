package bg.taxfiller.filing.model

import com.fasterxml.jackson.annotation.JsonInclude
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

    /** N12: an accountant acting for the client asked for documents (notification-service may e-mail the client). */
    const val DOCUMENTS_REQUESTED = "case.documents_requested"

    /** V17: an unfinished return of the owner will be deleted from a day on unless it changes (notification-service mails the owner). */
    const val DRAFT_EXPIRING = "case.draft_expiring"

    /** A withdrawn health consent was applied to an own return never filed: other services delete their copies of it. */
    const val HEALTH_DATA_ERASED = "case.health_data_erased"

    /** AC08, V17: a case was deleted (today only by the draft purge); billing-service frees a workspace slot from it. */
    const val DELETED = "case.deleted"

    /**
     * AF58: an answer of a firm's client's case was saved (every write, flag `portal.questionnaire`); work-service syncs
     * the return's document request from it. `case.answered` stays the first answer of a case (usage counters).
     */
    const val ANSWERS_CHANGED = "case.answers_changed"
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
    /** AF57: the firm of a firm's client's case (work-service follows her approval by it); left out otherwise. */
    @get:JsonInclude(JsonInclude.Include.NON_NULL)
    val firmId: UUID? = null,
)

/**
 * Payload of `case.documents_requested`: whose case, which request, how many items and who asked. Ids and a count only:
 * never the kinds asked for, never the notes.
 */
data class CaseDocumentsRequested(
    val eventId: UUID,
    val occurredAt: Instant,
    val caseId: UUID,
    val taxYear: Int,
    val taxpayerId: UUID,
    val requestId: UUID,
    val itemCount: Int,
    /** Token `act.sub`: the accountant who asked. */
    val actorId: UUID,
)

/**
 * Payload of `case.created` for a case a workspace holds (AC06): the usage fields plus [workspaceId] and [taxpayerId], from
 * which billing-service counts the workspace's client slots (AC08). A personal case keeps the plain usage payload.
 */
data class WorkspaceCaseCreated(
    val eventId: UUID,
    val occurredAt: Instant,
    val caseId: UUID,
    val taxYear: Int,
    val workspaceId: UUID,
    val taxpayerId: UUID,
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
    /** AF57: the firm of a firm's client's case; left out otherwise. */
    @get:JsonInclude(JsonInclude.Include.NON_NULL)
    val firmId: UUID? = null,
)

/**
 * Payload of `case.created` for a firm's client's case (AF57): the usage fields plus her [taxpayerId] and the firm's
 * [firmId] and [firmClientId], from which work-service links the case to the client's return job. Ids only.
 */
data class FirmCaseCreated(
    val eventId: UUID,
    val occurredAt: Instant,
    val caseId: UUID,
    val taxYear: Int,
    val taxpayerId: UUID,
    val firmId: UUID,
    val firmClientId: UUID,
)

/**
 * Payload of `case.health_data_erased`: prepared copies of versions below [preparedBefore] are to be deleted (left out
 * when the return held no health data), and so are the papers [documentIds]. Ids and a version only, never what was held.
 */
data class CaseHealthDataErased(
    val eventId: UUID,
    val occurredAt: Instant,
    val caseId: UUID,
    val taxYear: Int,
    val taxpayerId: UUID,
    @get:JsonInclude(JsonInclude.Include.NON_NULL)
    val preparedBefore: Int?,
    val documentIds: List<UUID>,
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

/**
 * Payload of `case.answers_changed` (AF58): an answer of a firm's client's case was saved. Ids and the year only, never
 * which question or its answer.
 */
data class CaseAnswersChanged(
    val eventId: UUID,
    val occurredAt: Instant,
    val caseId: UUID,
    val taxYear: Int,
    val firmId: UUID,
    /** The firm's client the case was opened for (`tax_case.firm_client_id`, as on `case.created`); left out when unknown. */
    @get:JsonInclude(JsonInclude.Include.NON_NULL)
    val firmClientId: UUID? = null,
)
