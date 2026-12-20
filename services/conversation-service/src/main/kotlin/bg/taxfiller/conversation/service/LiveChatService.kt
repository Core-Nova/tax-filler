package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.event.ChatReadFacts
import bg.taxfiller.conversation.event.ConversationEventRecorder
import bg.taxfiller.conversation.event.LiveChatEvents
import bg.taxfiller.conversation.event.MessageFacts
import bg.taxfiller.conversation.event.NotifyCommand
import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.FeatureFlags
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.model.ThreadKind
import bg.taxfiller.conversation.repository.ChatReadStore
import bg.taxfiller.conversation.repository.ChatReader
import bg.taxfiller.messaging.RecipientAudience
import bg.taxfiller.web.NotFoundException
import java.time.Clock
import java.time.Instant
import java.util.UUID

/** The client group's lead (practice-service's assignment, kept by absence cover), told when a contact writes. */
fun interface ClientLeads {
    fun leadOf(
        firmId: UUID,
        clientId: UUID,
    ): String?
}

/** Where the message path tells live chat that a chat message was written (inside the writer's transaction). */
fun interface LiveChatHooks {
    fun messageWritten(
        caller: Caller,
        message: StoredRecord,
        thread: StoredRecord,
    )
}

/**
 * The chat of a client group as one participant sees it: its thread (null before the first message), how many messages
 * of the other side came after the caller's own read marker, when the other side last read it and the latest message.
 */
data class ChatStateView(
    val threadId: UUID?,
    val unread: Int,
    val readByOtherAt: Instant?,
    val lastMessageAt: Instant?,
)

/** What live chat needs besides the thread access: the flag, the read markers, the events, the lead and the clock. */
class LiveChatPorts(
    val flags: FeatureFlags,
    val reads: ChatReadStore,
    val events: LiveChatEvents,
    val notices: ConversationEventRecorder,
    val leads: ClientLeads,
)

/**
 * Live chat (AF15, flag `firm.live_chat`, read per firm). Each participant of a client's chat has a read marker: a
 * member's in the AF13 table, a portal contact's beside it (`reader_kind`). The state answers the caller's unread count
 * (the other side's messages after their marker) and when the other side last read, so a sender sees "seen". Writing a
 * message moves the writer's own marker; a member's message raises `conversation.message.sent.v1`, a contact's tells the
 * client group's lead through `notify.requested` (`conversation.client_message`, ids only, a push without the text).
 * Reading raises `conversation.chat.read.v1`. Off, the routes are 404 and the hook does nothing.
 */
class LiveChatService(
    private val transactions: FirmTransactions,
    private val access: ThreadAccess,
    private val ports: LiveChatPorts,
    private val clock: Clock,
) : LiveChatHooks {
    private fun enabled(firmId: UUID): Boolean = ports.flags.enabled(FeatureFlags.LIVE_CHAT, firmId.toString(), emptySet())

    /** The caller's view of the chat of [clientId]; 404 while the flag is off or the client is not theirs to read. */
    fun state(
        caller: Caller,
        clientId: UUID,
    ): ChatStateView {
        if (!enabled(caller.firmId)) throw NotFoundException()
        return transactions.inFirm(caller.firmId) {
            access.requireClient(caller, clientId, write = false)
            viewOf(caller, access.chatThreadOf(caller, clientId))
        }
    }

    /** Everything in the chat of [clientId] so far is read by the caller; tells the other side. Nothing to read: no event. */
    fun markRead(
        caller: Caller,
        clientId: UUID,
    ): ChatStateView {
        if (!enabled(caller.firmId)) throw NotFoundException()
        return transactions.inFirm(caller.firmId) {
            access.requireClient(caller, clientId, write = false)
            val thread = access.chatThreadOf(caller, clientId)
            if (thread != null) {
                val now = clock.instant()
                ports.reads.mark(caller.firmId, thread.id, readerOf(caller), now)
                ports.events.chatRead(caller.eventActorId, ChatReadFacts(caller.firmId, thread.id, clientId, kindOf(caller), now))
            }
            viewOf(caller, thread)
        }
    }

    override fun messageWritten(
        caller: Caller,
        message: StoredRecord,
        thread: StoredRecord,
    ) {
        if (!enabled(caller.firmId)) return
        val clientId = thread.clientId ?: return
        ports.reads.mark(caller.firmId, thread.id, readerOf(caller), message.createdAt)
        if (!caller.isContact) {
            ports.events.messageSent(caller.eventActorId, MessageFacts(caller.firmId, message.id, thread.id, clientId, ThreadKind.CHAT))
            return
        }
        val lead = ports.leads.leadOf(caller.firmId, clientId) ?: return
        val refs = mapOf("messageId" to message.id.toString(), "threadId" to thread.id.toString(), "clientId" to clientId.toString())
        ports.notices.notifyRequested(
            caller.eventActorId,
            NotifyCommand(caller.firmId, CLIENT_MESSAGE, listOf(lead), refs, RecipientAudience.MEMBER),
        )
    }

    private fun viewOf(
        caller: Caller,
        thread: StoredRecord?,
    ): ChatStateView {
        if (thread == null) return ChatStateView(null, 0, null, null)
        val incoming = if (caller.isContact) OUT else IN
        val unread = ports.reads.unread(caller.firmId, thread.id, readerOf(caller), incoming)
        val other = if (caller.isContact) MEMBER else CONTACT
        val last =
            thread.data
                .path(ThreadKind.LAST_MESSAGE_AT)
                .asText("")
                .takeIf { it.isNotEmpty() }
                ?.let(Instant::parse)
        return ChatStateView(thread.id, unread, ports.reads.latestRead(caller.firmId, thread.id, other), last)
    }

    private fun readerOf(caller: Caller) = ChatReader(caller.sub, kindOf(caller))

    private fun kindOf(caller: Caller) = if (caller.isContact) CONTACT else MEMBER

    private companion object {
        const val MEMBER = "member"
        const val CONTACT = "contact"
        const val IN = "in"
        const val OUT = "out"
        const val CLIENT_MESSAGE = "conversation.client_message"
    }
}
