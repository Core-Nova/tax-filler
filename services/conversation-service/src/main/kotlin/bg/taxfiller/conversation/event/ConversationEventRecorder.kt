package bg.taxfiller.conversation.event

import bg.taxfiller.messaging.ConversationEvents
import bg.taxfiller.messaging.MessageReceived
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.NotifyRequested
import bg.taxfiller.messaging.OutboxWriter
import bg.taxfiller.messaging.TriageItemCreated
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.util.UUID

/** What a received message names: its firm, thread, client group (null while not filed) and channel code. */
data class MessageFacts(
    val firmId: UUID,
    val messageId: UUID,
    val threadId: UUID,
    val clientId: UUID?,
    val channel: String,
)

/** A `notify.requested` command: whom to notify ([recipientIds], account ids) by [eventKey], with id [refs] only. */
data class NotifyCommand(
    val firmId: UUID,
    val eventKey: String,
    val recipientIds: List<String>,
    val refs: Map<String, String>,
)

/**
 * Records conversation-service's events in the caller's transaction through its outbox; the relay publishes them with
 * the event id as the message id. Ids and channel codes only: never an address, a subject or message text. [actorId]
 * is the member who acted (token `act.sub`, else `sub`), or null when the system did (inbound mail).
 */
interface ConversationEventRecorder {
    fun triageItemCreated(
        actorId: String?,
        firmId: UUID,
        itemId: UUID,
        channel: String,
    )

    fun messageReceived(
        actorId: String?,
        message: MessageFacts,
    )

    /** The command `notify.requested` (a member was mentioned in a comment). */
    fun notifyRequested(
        actorId: String?,
        command: NotifyCommand,
    )
}

class OutboxConversationEventRecorder(
    private val outbox: OutboxWriter,
    private val json: ObjectMapper,
    private val clock: Clock,
) : ConversationEventRecorder {
    override fun triageItemCreated(
        actorId: String?,
        firmId: UUID,
        itemId: UUID,
        channel: String,
    ) {
        val id = UUID.randomUUID()
        add(id, ConversationEvents.TRIAGE_ITEM_CREATED, TriageItemCreated(id, clock.instant(), firmId, actorId, itemId, channel))
    }

    override fun messageReceived(
        actorId: String?,
        message: MessageFacts,
    ) {
        val id = UUID.randomUUID()
        val payload =
            MessageReceived(
                id,
                clock.instant(),
                message.firmId,
                actorId,
                message.messageId,
                message.threadId,
                message.clientId,
                message.channel,
            )
        add(id, ConversationEvents.MESSAGE_RECEIVED, payload)
    }

    override fun notifyRequested(
        actorId: String?,
        command: NotifyCommand,
    ) {
        val id = UUID.randomUUID()
        val payload =
            NotifyRequested(id, clock.instant(), command.firmId, actorId, command.eventKey, command.recipientIds, command.refs)
        add(id, NotifyContract.REQUESTED, payload)
    }

    private fun add(
        id: UUID,
        subject: String,
        payload: Any,
    ) = outbox.add(id, subject, json.writeValueAsString(payload), clock.instant())
}
