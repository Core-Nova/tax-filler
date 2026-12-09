package bg.taxfiller.messaging

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * Events of conversation-service (AX08, contracts/asyncapi/events.yaml): a triage item was made, a message arrived.
 * Stream `CONVERSATION`, subjects `conversation.>`, kept 30 days like the other firm events. Ids and channel codes
 * only, never an address, a subject or message text.
 */
object ConversationEvents {
    const val STREAM = "CONVERSATION"
    const val TRIAGE_ITEM_CREATED = "conversation.triage.item_created.v1"
    const val MESSAGE_RECEIVED = "conversation.message.received.v1"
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
