package bg.taxfiller.practice.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.Instant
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

/** `GET /v1/services`. */
data class ServiceListParams(
    val status: String? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/engagements`. */
data class EngagementListParams(
    val status: String? = null,
    val client: UUID? = null,
    val entity: UUID? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/proposals`. */
data class ProposalListParams(
    val status: String? = null,
    val client: UUID? = null,
    val assignee: UUID? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `SendProposalRequest`: the cover text (to the provider only) and how the signer is reached. */
data class SendProposalRequest(
    @field:Size(max = 1000) val message: String? = null,
    @field:Pattern(regexp = "portal|email") val channel: String? = null,
)

/** `SignCallback`: what the e-signature provider reports; read only after its signature is verified. */
data class SignCallback(
    @field:NotBlank @field:Size(max = 80) val eventId: String? = null,
    @field:NotBlank @field:Pattern(regexp = "viewed|signed|declined") val outcome: String? = null,
    val occurredAt: Instant? = null,
    @field:Size(max = 200) val signedDocumentRef: String? = null,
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

/** `GET /v1/poas`. */
data class PoaListParams(
    val status: String? = null,
    val client: UUID? = null,
    val entity: UUID? = null,
    val expiringWithin: Int? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/keps`. */
data class KepListParams(
    val status: String? = null,
    val holder: UUID? = null,
    val expiringWithin: Int? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/intake-forms` and `GET /v1/portal-access`. */
data class StatusClientListParams(
    val status: String? = null,
    val client: UUID? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)
