package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.event.ConversationEventRecorder
import bg.taxfiller.conversation.event.MessageFacts
import bg.taxfiller.conversation.event.NotifyCommand
import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.FeedbackKinds
import bg.taxfiller.conversation.model.MessageKind
import bg.taxfiller.conversation.model.RecordDataShape
import bg.taxfiller.conversation.model.RecordFieldNames
import bg.taxfiller.conversation.model.RecordFilters
import bg.taxfiller.conversation.model.RecordPageView
import bg.taxfiller.conversation.model.RecordQuery
import bg.taxfiller.conversation.model.RecordView
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.model.ThreadKind
import bg.taxfiller.conversation.model.ValidationFailedException
import bg.taxfiller.conversation.repository.PortalContacts
import bg.taxfiller.messaging.RecipientAudience
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import bg.taxfiller.records.StoredAnswer
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/** Which messages a list asks for: one thread's, or the chat of one client group; and the page. */
data class MessageSelection(
    val thread: UUID?,
    val client: UUID?,
    val limit: Int,
    val cursor: String?,
)

/**
 * What the message routes work with besides the record core: shapes, access, the thread counters, the events and the
 * client groups' portal contacts (told when a member writes in their chat, and asked for a rating, AF43).
 */
data class MessageParts(
    val shape: RecordDataShape,
    val access: ThreadAccess,
    val counters: ThreadCounters,
    val chat: ChatEvents,
    val json: ObjectMapper,
)

/** What else learns of a chat message: absence cover, the inbox tools (AF37), live chat (AF15) and the line it asks about (AF58). */
data class ChatHooks(
    val cover: CoverHooks,
    val inbox: InboxHooks,
    val live: LiveChatHooks,
    val about: MessageAbout,
)

/** Where a chat message is announced: the events and commands, and the portal contacts a member's message tells. */
data class ChatEvents(
    val events: ConversationEventRecorder,
    val contacts: PortalContacts,
    val feedback: FeedbackRequests,
    val hooks: ChatHooks,
)

/**
 * Messages and client chat. A list is one thread's messages, oldest first, or the chat of a client group (its open
 * chat thread). A firm member writes to the client in a thread's chat (`mail.send`); a portal contact writes to the
 * firm in their client's chat (`portal.message`), and the client's chat thread is made on first use. A member's
 * message is `sent` and asks for a notification of the client's portal contacts (`notify.requested`, event key
 * `conversation.chat_message`); a contact's is `received` (unread for the firm) and raises
 * `conversation.message.received.v1`. Bodies are sealed; events and history carry ids and field names only.
 */
class MessageService(
    core: RecordCore,
    private val queries: RecordQueryService,
    private val commands: RecordCommandService,
    private val parts: MessageParts,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val views = core.views
    private val sealed = core.sealed
    private val clock = core.clock

    fun list(
        caller: Caller,
        selection: MessageSelection,
    ): RecordPageView {
        if ((selection.thread == null) == (selection.client == null)) throw ValidationFailedException("thread", "required")
        val thread =
            transactions.inFirm(caller.firmId) {
                selection.thread?.let { parts.access.readable(caller, it) }
                    ?: selection.client!!.let { client ->
                        parts.access.requireClient(caller, client, write = false)
                        parts.access.chatThreadOf(caller, client)
                    }
            } ?: return RecordPageView(emptyList(), null, emptyMap())
        val channel = if (caller.isContact) ThreadKind.CHAT else null
        val query =
            RecordQuery(filters = RecordFilters(thread = thread.id, channel = channel), limit = selection.limit, cursor = selection.cursor)
        return queries.list(MessageKind, caller, query, decided = true)
    }

    /** Writes a chat message, or answers a retry with the message the first request made. */
    fun post(
        caller: Caller,
        command: CreateCommand,
    ): RecordView =
        transactions.inFirm(caller.firmId) {
            val previous = store.idempotency.previous(caller.firmId, command.key, command.requestBody)
            if (previous != null) {
                commands.replay(MessageKind, caller, previous)
            } else {
                val record = write(caller, parts.shape.normalise(MessageKind.type, command.data))
                val answer = StoredAnswer(CREATED, parts.json.writeValueAsString(mapOf(ID to record.id)))
                store.idempotency.remember(caller.firmId, command.key, command.requestBody, answer)
                views.view(MessageKind, caller, record)
            }
        }

    private fun write(
        caller: Caller,
        input: ObjectNode,
    ): StoredRecord {
        val thread = target(caller, input)
        val now = clock.instant()
        val contact = caller.isContact
        val data =
            parts.json
                .createObjectNode()
                .put(RecordFieldNames.THREAD_ID, thread.id.toString())
                .put(MessageKind.DIRECTION, if (contact) "in" else "out")
                .put(ThreadKind.CHANNEL, ThreadKind.CHAT)
                .put(MessageKind.AUTHOR_KIND, if (contact) "contact" else "member")
                .put(MessageKind.AUTHOR_ID, caller.sub)
                .put(MessageKind.SENT_AT, now.toString())
        input.get(MessageKind.ATTACHMENTS)?.let { data.set<ObjectNode>(MessageKind.ATTACHMENTS, it) }
        aboutOf(caller, input)?.let { data.put(MessageKind.ABOUT, it) }
        val status = if (contact) MessageKind.RECEIVED else MessageKind.SENT
        val message = StoredRecord(UUID.randomUUID(), caller.firmId, thread.clientId, 1, status, data, now, now)
        store.writer.insert(MessageKind.table, store.rows.toRow(message))
        sealed.seal(MessageKind, caller.firmId, message.id, mapOf(MessageKind.BODY to input.path(MessageKind.BODY).asText()))
        store.activity.add(RecordRef(caller.firmId, MessageKind.type, message.id), HistoryLine(now, caller.actorId, HistoryKind.CREATED))
        parts.counters.messageAdded(caller, thread, now, unread = contact)
        parts.chat.hooks.live
            .messageWritten(caller, message, thread)
        if (contact) {
            parts.chat.events.messageReceived(
                caller.eventActorId,
                MessageFacts(caller.firmId, message.id, thread.id, thread.clientId, ThreadKind.CHAT),
            )
            parts.chat.hooks.cover
                .chatReceived(caller.firmId, thread, message)
            parts.chat.hooks.inbox
                .contactReplied(caller.firmId, thread.id, now)
        } else {
            parts.chat.hooks.inbox
                .memberReplied(caller.firmId, thread.id, caller.actorId, now)
            parts.chat.events.replySent(
                caller.eventActorId,
                MessageFacts(caller.firmId, message.id, thread.id, thread.clientId, ThreadKind.CHAT),
                caller.sub,
            )
            notifyContacts(caller, message, thread)
        }
        return message
    }

    /** The record the message is about (AF58): checked when the flag is on, ignored (as an unknown field) when it is off. */
    private fun aboutOf(
        caller: Caller,
        input: ObjectNode,
    ): String? {
        val value = input.get(MessageKind.ABOUT)?.takeIf { !it.isNull }?.asText() ?: return null
        return if (parts.chat.hooks.about
                .enabled(caller.firmId)
        ) {
            parts.chat.hooks.about
                .checked(value)
        } else {
            null
        }
    }

    /** A member wrote in a client's chat: its portal contacts are told (ids only), when it has any. */
    private fun notifyContacts(
        caller: Caller,
        message: StoredRecord,
        thread: StoredRecord,
    ) {
        val clientId = thread.clientId ?: return
        val recipients = parts.chat.contacts.of(caller.firmId, clientId)
        if (recipients.isEmpty()) return
        val refs = mapOf("messageId" to message.id.toString(), "threadId" to thread.id.toString(), "clientId" to clientId.toString())
        parts.chat.events.notifyRequested(
            caller.eventActorId,
            NotifyCommand(caller.firmId, CHAT_MESSAGE, recipients, refs, RecipientAudience.CONTACT),
        )
        parts.chat.feedback.request(FeedbackSubject(caller.firmId, clientId, FeedbackKinds.MESSAGE, message.id, caller.sub))
    }

    /** The thread the message goes to: the one it names, or the client's chat thread (made now when it has none). */
    private fun target(
        caller: Caller,
        input: ObjectNode,
    ): StoredRecord {
        val threadId = uuidIn(input, RecordFieldNames.THREAD_ID)
        val clientId = uuidIn(input, RecordRules.CLIENT_ID)
        if (threadId != null && clientId != null) throw ValidationFailedException(RecordRules.CLIENT_ID, "not_allowed")
        if (threadId != null) return parts.access.writable(caller, threadId)
        if (clientId == null) throw ValidationFailedException(THREAD, "required")
        parts.access.requireClient(caller, clientId, write = true)
        val existing = parts.access.chatThreadOf(caller, clientId)
        if (existing !=
            null
        ) {
            return store.reader.findForUpdate(ThreadKind.table, caller.firmId, existing.id).let { store.rows.toModel(it!!) }
        }
        return parts.counters.newChatThread(caller, clientId, parts.json.createObjectNode())
    }

    private companion object {
        const val CREATED = 201
        const val ID = "id"
        const val THREAD = "threadId"
        const val CHAT_MESSAGE = "conversation.chat_message"
    }
}
