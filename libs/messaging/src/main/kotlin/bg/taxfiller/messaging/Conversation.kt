package bg.taxfiller.messaging

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * Events of conversation-service (AX08, contracts/asyncapi/events.yaml): a triage item was made or changed (AX12), a
 * message arrived.
 * Stream `CONVERSATION`, subjects `conversation.>`, kept 30 days like the other firm events. Ids and channel codes
 * only, never an address, a subject or message text.
 */
object ConversationEvents {
    const val STREAM = "CONVERSATION"
    const val TRIAGE_ITEM_CREATED = "conversation.triage.item_created.v1"

    /** AX12: a triage item's status, assignee or client group changed (insights-service counts open triage). */
    const val TRIAGE_ITEM_CHANGED = "conversation.triage.item_changed.v1"
    const val MESSAGE_RECEIVED = "conversation.message.received.v1"

    /** AF43: a portal contact rated a filed job or a firm reply, or changed the rating (insights-service's satisfaction reports). */
    const val FEEDBACK_RATED = "conversation.feedback.rated.v1"
    const val MENTION_CREATED = "conversation.mention.created.v1"
    val RETENTION: Duration = Duration.ofDays(30)

    val streamSpec = StreamSpec(STREAM, listOf("conversation.>"), RETENTION)
}

/** Payload of `conversation.triage.item_created.v1`: [channel] is `email` for inbound mail. */
data class TriageItemCreated(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val itemId: UUID,
    val channel: String,
)

/**
 * Payload of `conversation.triage.item_changed.v1` (AX12): triage item [itemId] after a command or the snooze sweep
 * changed its [status] (`new`, `assigned`, `snoozed`, `done`), its [assigneeId] (account id) or its [clientId] (null
 * while not filed). Ids and codes only, never the subject, the sender or the resolution note.
 */
data class TriageItemChanged(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val itemId: UUID,
    val status: String,
    val assigneeId: String?,
    val clientId: UUID?,
)

/** Payload of `conversation.message.received.v1`; [clientId] is left out while the thread is filed to no client group. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class MessageReceived(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val messageId: UUID,
    val threadId: UUID,
    val clientId: UUID?,
    val channel: String,
)

/**
 * Payload of `conversation.feedback.rated.v1` (AF43): contact [actorId] rated [kind] (`job` or `message`) [subjectId]
 * with [score] 1 to 5; [memberId] is the job's preparer or the reply's author (account id, null when none). A change within
 * the 7 days sends the event again with the same [feedbackId] and a later [occurredAt]. Ids and the score only, never the comment.
 */
data class FeedbackRated(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val feedbackId: UUID,
    val kind: String,
    val subjectId: UUID,
    val clientId: UUID,
    val memberId: String?,
    val score: Int,
)
