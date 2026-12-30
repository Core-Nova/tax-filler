package bg.taxfiller.compliance.dto

import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.LocalDate
import java.util.UUID

// The query parameters of each list (contract `parameters`), bound from the query string. `limit` and `cursor` are
// checked by the service (400 `validation_failed`); `sort` is a field name with `-` in front for descending.

/** `GET /v1/aml-files`: `q` is an owner's whole name or identifier (owners are sealed; matched by a keyed index). */
data class AmlFileListParams(
    val status: String? = null,
    val client: UUID? = null,
    val rating: String? = null,
    val dueBefore: String? = null,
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

/** `AmlCheckInput`: the result of one check. */
data class AmlCheckInput(
    @field:NotNull val done: Boolean? = null,
    val evidenceDate: LocalDate? = null,
    @field:Size(max = 500) val note: String? = null,
)

/** `AmlRetentionInput`: a later end (`longer_term` with `keepUntil`) or a later start (`calendar_year` with `countFrom`). */
data class AmlRetentionInput(
    @field:NotNull @field:Pattern(regexp = "longer_term|calendar_year") val reason: String? = null,
    val keepUntil: LocalDate? = null,
    val countFrom: LocalDate? = null,
)

/** `AmlHoldInput`: why the file is held (a neutral code, no free text). */
data class AmlHoldInput(
    @field:NotNull @field:Pattern(regexp = "firm_decision|legal_claim") val reason: String? = null,
)
