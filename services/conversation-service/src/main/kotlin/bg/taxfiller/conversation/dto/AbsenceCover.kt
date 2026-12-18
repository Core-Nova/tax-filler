package bg.taxfiller.conversation.dto

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.LocalDate
import java.util.UUID

/**
 * `GET /v1/away`: whether the member a client deals with is away today. Account ids and a date only; the client
 * screens show the person's first name when they have one.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class AwayNotice(
    val away: Boolean,
    val memberId: UUID? = null,
    val coverId: UUID? = null,
    val until: LocalDate? = null,
)

/** What the cover handled of a returning member's inbox: ids and counts only. */
data class ConversationHandBack(
    val from: LocalDate,
    val to: LocalDate,
    val coverId: UUID?,
    val triageItemIds: List<UUID>,
    val threadIds: List<UUID>,
    val itemsDone: Int,
    val itemsOpen: Int,
)

/** `GET /v1/hand-back`: the summary, or `null` when the caller was not away lately (or the flag is off). */
data class ConversationHandBackResponse(
    @field:JsonInclude(JsonInclude.Include.ALWAYS) val summary: ConversationHandBack?,
)
