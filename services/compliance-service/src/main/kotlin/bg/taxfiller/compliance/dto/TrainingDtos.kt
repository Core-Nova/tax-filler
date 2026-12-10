package bg.taxfiller.compliance.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

// The training log schemas of contracts/openapi/compliance.yaml. Member ids are account ids (token `sub`).

/** `TrainingEntryData`: a member took an AML training on a date. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class TrainingEntryData(
    @field:NotNull val memberId: UUID? = null,
    @field:NotNull val trainedOn: LocalDate? = null,
    @field:NotBlank @field:Size(max = 200) val topic: String? = null,
    @field:Pattern(regexp = "[0-9]{1,2}([.][05])?") val hours: String? = null,
    @field:Size(max = 200) val provider: String? = null,
)

/** `TrainingEntry`: an entry with its id and when it was logged. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class TrainingEntryDto(
    val id: UUID,
    val memberId: UUID,
    val trainedOn: LocalDate,
    val topic: String,
    val hours: String? = null,
    val provider: String? = null,
    val createdAt: Instant,
)

/** `TrainingPage`. */
data class TrainingPage(
    val items: List<TrainingEntryDto>,
    @get:JsonInclude(JsonInclude.Include.ALWAYS) val nextCursor: String?,
)

/** `GET /v1/training-log`: one member, one calendar year, the page. */
data class TrainingListParams(
    val member: UUID? = null,
    val year: Int? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)
