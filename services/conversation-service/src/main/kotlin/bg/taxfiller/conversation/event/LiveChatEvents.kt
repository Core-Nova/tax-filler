package bg.taxfiller.conversation.event

import bg.taxfiller.messaging.ChatRead
import bg.taxfiller.messaging.ConversationEvents
import bg.taxfiller.messaging.MessageSent
import bg.taxfiller.messaging.OutboxWriter
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.time.Instant
import java.util.UUID

/** What `conversation.chat.read.v1` names: the chat thread, its client group, the reader's side and the read time. */
data class ChatReadFacts(
    val firmId: UUID,
    val threadId: UUID,
    val clientId: UUID,
    val readerKind: String,
    val readAt: Instant,
)

/**
 * The live chat events (AF15, flag `firm.live_chat`), recorded through the outbox in the caller's transaction: a member's
 * chat message and a read marker that moved. The BFF turns them into `chat.changed` on the firm and portal event
 * streams. Ids, codes and times only, never message text.
 */
interface LiveChatEvents {
    /** `conversation.message.sent.v1`: a member wrote in a client's chat ([MessageFacts.clientId] is set for chat). */
    fun messageSent(
        actorId: String?,
        message: MessageFacts,
    )

    /** `conversation.chat.read.v1`: a member or a portal contact read the chat up to [ChatReadFacts.readAt]. */
    fun chatRead(
        actorId: String?,
        read: ChatReadFacts,
    )
}

class OutboxLiveChatEvents(
    private val outbox: OutboxWriter,
    private val json: ObjectMapper,
    private val clock: Clock,
) : LiveChatEvents {
    override fun messageSent(
        actorId: String?,
        message: MessageFacts,
    ) {
        val clientId = message.clientId ?: return
        val id = UUID.randomUUID()
        val payload =
            MessageSent(id, clock.instant(), message.firmId, actorId, message.messageId, message.threadId, clientId, message.channel)
        add(id, ConversationEvents.MESSAGE_SENT, payload)
    }

    override fun chatRead(
        actorId: String?,
        read: ChatReadFacts,
    ) {
        val id = UUID.randomUUID()
        val payload = ChatRead(id, clock.instant(), read.firmId, actorId, read.threadId, read.clientId, read.readerKind, read.readAt)
        add(id, ConversationEvents.CHAT_READ, payload)
    }

    private fun add(
        id: UUID,
        subject: String,
        payload: Any,
    ) = outbox.add(id, subject, json.writeValueAsString(payload), clock.instant())
}
