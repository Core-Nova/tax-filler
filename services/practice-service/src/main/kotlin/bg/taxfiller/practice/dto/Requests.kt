package bg.taxfiller.practice.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.Valid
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

/** One member who may file, and by which power of attorney (AF33). */
data class FilerResponse(
    val memberId: String,
    val via: String,
    val poaId: UUID,
    val validTo: java.time.LocalDate?,
)

/** The firm's own valid power of attorney for the entity and authority (AF33). */
data class FirmPowerResponse(
    val poaId: UUID,
    val validTo: java.time.LocalDate?,
)

/** `GET /v1/entities/{id}/filing-authority`: who may file for the entity at the authority on [asOf] (a Sofia date). */
data class FilingAuthorityResponse(
    val entityId: UUID,
    val authority: String,
    val asOf: java.time.LocalDate,
    val filers: List<FilerResponse>,
    val firmPower: FirmPowerResponse?,
) {
    companion object {
        fun of(view: bg.taxfiller.practice.model.FilingAuthority) =
            FilingAuthorityResponse(
                view.entityId,
                view.authority,
                view.asOf,
                view.filers.map { FilerResponse(it.memberId, it.via, it.poaId, it.validTo) },
                view.firmPower?.let { FirmPowerResponse(it.poaId, it.validTo) },
            )
    }
}

/** `AcceptProposalRequest` (AF32): the tick, the name typed as the signature, the text version seen (its hash) and a hash of the client's address. */
data class AcceptProposalRequest(
    val consent: Boolean? = null,
    @field:Size(max = 120) val signerName: String? = null,
    @field:Size(max = 64) val contentHash: String? = null,
    @field:Size(max = 64) val ipHash: String? = null,
    /** V44, a private person only: the hash of the consumer information shown, and the early-start statements (both or none). */
    @field:Size(max = 64) val consumerInformationHash: String? = null,
    @field:Valid val expressRequest: ConsumerTextConsent? = null,
    @field:Valid val withdrawalAcknowledgement: ConsumerTextConsent? = null,
)

/** `DeclineProposalRequest` (AF32): why the client says no (required, at most 500 characters). */
data class DeclineProposalRequest(
    @field:Size(max = 500) val reason: String? = null,
)

/** `FeeChangeRequest` (AF32): a percent (decimal, `-50` to `100`) applied to the fees of a renewal draft's lines from their previous fee. */
data class FeeChangeRequest(
    @field:jakarta.validation.constraints.NotNull
    @field:Pattern(regexp = "^-?[0-9]{1,3}(\\.[0-9]{1,2})?$")
    val percent: String? = null,
)
