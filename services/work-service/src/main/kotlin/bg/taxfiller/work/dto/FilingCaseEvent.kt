package bg.taxfiller.work.dto

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/**
 * The fields work-service reads of filing-service's `case.created`, `case.answered`, `case.status_changed`,
 * `case.awaiting_approval` and `case.approved` (asyncapi `CaseEvent`, `CaseStatusChanged`, `CaseApprovalStep`; a
 * tolerant reader: other fields are ignored). [firmId] and [firmClientId] are set on a firm client's case only (AF57).
 * Ids, the year and status codes only: never an answer or an amount.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FilingCaseEvent(
    val eventId: UUID,
    val occurredAt: Instant? = null,
    val caseId: UUID,
    val taxYear: Int? = null,
    val firmId: UUID? = null,
    val firmClientId: UUID? = null,
    val taxpayerId: UUID? = null,
    val from: String? = null,
    val to: String? = null,
    val actorId: String? = null,
)
