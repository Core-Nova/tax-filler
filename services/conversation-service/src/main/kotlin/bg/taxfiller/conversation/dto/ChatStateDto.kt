package bg.taxfiller.conversation.dto

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Instant
import java.util.UUID

/**
 * `GET /v1/chat/state` and `POST /v1/chat/read` (AF15): the caller's view of a client's chat. `threadId` is null before
 * the first message; `unread` counts the other side's messages after the caller's own read marker; `readByOtherAt` is
 * when the other side (members for a contact, the client's contacts for a member) last read it. Ids, a count and times.
 */
data class ChatStateDto(
    @field:JsonInclude(JsonInclude.Include.ALWAYS) val threadId: UUID?,
    val unread: Int,
    @field:JsonInclude(JsonInclude.Include.ALWAYS) val readByOtherAt: Instant?,
    @field:JsonInclude(JsonInclude.Include.ALWAYS) val lastMessageAt: Instant?,
)
