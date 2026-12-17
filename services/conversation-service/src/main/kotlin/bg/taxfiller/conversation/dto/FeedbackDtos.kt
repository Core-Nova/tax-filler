package bg.taxfiller.conversation.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import java.time.Instant
import java.util.UUID

/** `PUT /v1/feedback/{id}`: the score (1 to 5) and an optional comment of at most 500 characters. */
data class FeedbackInput(
    @field:NotNull @field:Min(1) @field:Max(5) val score: Int? = null,
    @field:Size(max = 500) val comment: String? = null,
)

/** Contract `Feedback`: one request for a rating; `score`, `comment` and `changeableUntil` once it is rated. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class FeedbackDto(
    val id: UUID,
    val kind: String,
    val subjectId: UUID,
    val clientId: UUID,
    val requestedAt: Instant,
    val score: Int?,
    val comment: String?,
    val changeableUntil: Instant?,
)

/** Contract `FeedbackPrompt`: the request to answer now and the latest answer still open to change. */
@JsonInclude(JsonInclude.Include.ALWAYS)
data class FeedbackPromptDto(
    val pending: FeedbackDto?,
    val recent: FeedbackDto?,
)
