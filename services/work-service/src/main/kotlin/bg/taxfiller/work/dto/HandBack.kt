package bg.taxfiller.work.dto

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.LocalDate
import java.util.UUID

/** What the cover took of a returning member's tasks (AF05): ids and counts only, never a title. */
data class HandBackSummary(
    val from: LocalDate,
    val to: LocalDate,
    val coverId: UUID?,
    val taskIds: List<UUID>,
    val tasksDone: Int,
    val tasksOpen: Int,
)

/** `GET /v1/hand-back`: the summary, or `null` when the caller was not away lately (or the flag is off for the firm). */
data class HandBackResponse(
    @field:JsonInclude(JsonInclude.Include.ALWAYS) val summary: HandBackSummary?,
)
