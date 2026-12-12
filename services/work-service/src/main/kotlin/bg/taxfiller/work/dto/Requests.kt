package bg.taxfiller.work.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.Size
import java.time.LocalDate
import java.util.UUID

// The query parameters of each list (contract `parameters`), bound from the query string. `limit` and `cursor` are
// checked by the service (400 `validation_failed`); `sort` is a field name with `-` in front for descending.

/** `GET /v1/jobs`. */
data class JobListParams(
    val status: String? = null,
    val assignee: UUID? = null,
    val client: UUID? = null,
    val entity: UUID? = null,
    val period: String? = null,
    val coveredFor: UUID? = null,
    val due: LocalDate? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/tasks`. */
data class TaskListParams(
    val status: String? = null,
    val assignee: UUID? = null,
    val client: UUID? = null,
    val entity: UUID? = null,
    val job: UUID? = null,
    val coveredFor: UUID? = null,
    val due: LocalDate? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `TransitionRequest`: the target status (one of the record's `actions`) and the fields the move asks for. */
data class TransitionRequest(
    @field:NotBlank @field:Size(max = 40) val to: String? = null,
    val input: Map<String, Any?>? = null,
)

/** `BulkRequest`: one action on up to 200 records. */
data class BulkRequest(
    @field:NotEmpty @field:Size(max = 200) val ids: List<UUID>? = null,
    @field:NotBlank @field:Size(max = 40) val action: String? = null,
    val input: Map<String, Any?>? = null,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class BulkItemResult(
    val id: UUID,
    val ok: Boolean,
    val code: String? = null,
)

/** `BulkResult`: one result per id, in the order sent. */
data class BulkResult(
    val results: List<BulkItemResult>,
)

/** `GET /v1/requests`. */
data class RequestListParams(
    val status: String? = null,
    val assignee: UUID? = null,
    val client: UUID? = null,
    val entity: UUID? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/meetings`: [from] and [to] bound the start date (inclusive). */
data class MeetingListParams(
    val status: String? = null,
    val assignee: UUID? = null,
    val client: UUID? = null,
    val from: LocalDate? = null,
    val to: LocalDate? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/slots`: [assignee] is the slot's member. */
data class SlotListParams(
    val assignee: UUID? = null,
    val from: LocalDate? = null,
    val to: LocalDate? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/nra-letters`: [assignee] is the letter's owner. */
data class NraLetterListParams(
    val status: String? = null,
    val assignee: UUID? = null,
    val client: UUID? = null,
    val entity: UUID? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/approvals`. */
data class ApprovalListParams(
    val status: String? = null,
    val client: UUID? = null,
    val entity: UUID? = null,
    val job: UUID? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/deadlines`: [from] and [to] bound the due date (inclusive). */
data class DeadlineListParams(
    val status: String? = null,
    val client: UUID? = null,
    val entity: UUID? = null,
    val from: LocalDate? = null,
    val to: LocalDate? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/time-entries`: [week] is an ISO week such as `2026-W49`. */
data class TimeEntryListParams(
    val status: String? = null,
    val member: UUID? = null,
    val job: UUID? = null,
    val week: String? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/timesheets` (approvers). */
data class TimesheetListParams(
    val status: String? = null,
    val member: UUID? = null,
    val week: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/automations`. */
data class AutomationListParams(
    val status: String? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/capacity`: the weeks touching [from]..[to], for one [member] or everyone. */
data class CapacityParams(
    val from: LocalDate? = null,
    val to: LocalDate? = null,
    val member: UUID? = null,
)
