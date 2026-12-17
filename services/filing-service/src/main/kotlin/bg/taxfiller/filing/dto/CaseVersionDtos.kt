package bg.taxfiller.filing.dto

import bg.taxfiller.filing.CaseResponse
import com.fasterxml.jackson.annotation.JsonInclude
import com.fasterxml.jackson.databind.JsonNode
import java.time.Instant

/** One line of `GET /v1/cases/{id}/history` (PV19): no names and no values, the statuses of a status change aside. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class TimelineEntryDto(
    val seq: Int,
    val kind: String,
    val at: Instant,
    val caseVersion: Int?,
    val subject: String?,
    /** `owner`, `delegate`, `staff` or `system`. */
    val actorRole: String,
    val statusFrom: String?,
    val statusTo: String?,
)

data class CaseTimelineDto(
    val caseVersion: Int,
    val complete: Boolean,
    val entries: List<TimelineEntryDto>,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class AnswerDiffDto(
    val key: String,
    val change: String,
    val before: JsonNode?,
    val after: JsonNode?,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class FormRowDiffDto(
    val code: String,
    val label: JsonNode?,
    val change: String,
    val before: String?,
    val after: String?,
)

/** `GET /v1/cases/{id}/versions/{from}/compare/{to}`; `formRows` is left out when either version has no computation. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class VersionComparisonDto(
    val from: Int,
    val to: Int,
    val complete: Boolean,
    val answers: List<AnswerDiffDto>,
    val formRows: List<FormRowDiffDto>?,
    val versionsWithoutComputation: List<Int>,
)

/** Body of `POST /v1/cases/{id}/restore`: the earlier case version whose answers apply again. */
data class RestoreBody(
    val version: Int? = null,
)

data class RestoreResponseDto(
    val case: CaseResponse,
    val fromVersion: Int,
    val changed: Int,
)
