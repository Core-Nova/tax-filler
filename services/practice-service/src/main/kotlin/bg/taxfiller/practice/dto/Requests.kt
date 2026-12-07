package bg.taxfiller.practice.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.Size
import java.util.UUID

// The query parameters of each list (contract `parameters`), bound from the query string. `limit` and `cursor` are
// checked by the service (400 `validation_failed`); `sort` is a field name with `-` in front for descending.

/** `GET /v1/clients`. */
data class ClientGroupListParams(
    val status: String? = null,
    val assignee: UUID? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/entities`. */
data class EntityListParams(
    val status: String? = null,
    val client: UUID? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/contacts` and `GET /v1/facts`. */
data class ClientEntityListParams(
    val client: UUID? = null,
    val entity: UUID? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/assignments`. */
data class AssignmentListParams(
    val client: UUID? = null,
    val assignee: UUID? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `TransitionRequest`: the target status (one of the record's `actions`) and the fields the move asks for. */
data class TransitionRequest(
    @field:NotBlank @field:Size(max = 40) val to: String? = null,
    val input: Map<String, Any?>? = null,
)

/** `BulkRequest`: one action on up to 200 client groups. */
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
