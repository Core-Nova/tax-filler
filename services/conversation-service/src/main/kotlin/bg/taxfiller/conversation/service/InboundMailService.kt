package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.entity.InboundMessageRow
import bg.taxfiller.conversation.event.ConversationEventRecorder
import bg.taxfiller.conversation.event.MessageFacts
import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.FeatureFlags
import bg.taxfiller.conversation.model.FiledAttachment
import bg.taxfiller.conversation.model.InboundCall
import bg.taxfiller.conversation.model.InboundMailReader
import bg.taxfiller.conversation.model.InboundMessage
import bg.taxfiller.conversation.model.InboundRoute
import bg.taxfiller.conversation.model.InboundSignature
import bg.taxfiller.conversation.model.MailboxKind
import bg.taxfiller.conversation.model.MessageKind
import bg.taxfiller.conversation.model.RecordKind
import bg.taxfiller.conversation.model.SenderMatch
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.model.ThreadKind
import bg.taxfiller.conversation.model.TriageItemKind
import bg.taxfiller.conversation.repository.InboundMessages
import bg.taxfiller.conversation.repository.MailboxTokens
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** Where the inbound webhook reads from: the mailbox tokens, the messages taken in, the parser and the signature check. */
data class InboundPorts(
    val tokens: MailboxTokens,
    val messages: InboundMessages,
    val reader: InboundMailReader,
    val signature: InboundSignature,
)

/** What the inbound webhook works with besides storage: the flag, the events, the seal and JSON. */
data class InboundEffects(
    val flags: FeatureFlags,
    val events: ConversationEventRecorder,
    val sealed: SealedFields,
    val json: ObjectMapper,
    val hooks: InboundHooks,
)

/** Who else hears of a message taken in: absence cover (AF05) and the replied mark of sent mail (AX08; none by default). */
data class InboundHooks(
    val cover: CoverHooks,
    val replies: InboundReplies = InboundReplies.NONE,
    val threads: ThreadSearchFeed,
)

/** Told, in the firm's transaction, that an inbound message joined [threadId] answering the Message-IDs [answers] (AX08). */
fun interface InboundReplies {
    fun threaded(
        firmId: UUID,
        threadId: UUID,
        answers: List<String>,
    )

    companion object {
        val NONE = InboundReplies { _, _, _ -> }
    }
}

/** A record the system makes from inbound mail: its type, client group, `data` and the personal fields to seal. */
private class NewRecord(
    val kind: RecordKind,
    val clientId: UUID?,
    val data: ObjectNode,
    val secrets: Map<String, Any?>,
)

/**
 * What raw mail (AF14) already decided before the firm's transaction: the thread its headers or reply address lead to,
 * the client contact the sender matched, the attachments as document-service file ids (JSON) and what to do inside the
 * same transaction once the thread is known (the Message-IDs it has seen).
 */
class ThreadHint(
    val threadId: UUID? = null,
    val match: SenderMatch? = null,
    val attachmentsJson: String? = null,
    val filed: List<FiledAttachment> = emptyList(),
    val afterTaken: (threadId: UUID) -> Unit = {},
    /** The Message-IDs the raw message answers (`In-Reply-To`, then `References` newest first), for the replied mark (AX08). */
    val answers: List<String> = emptyList(),
)

/** How much the webhook takes: the largest body and how far the provider's time may be from ours. */
data class InboundSettings(
    val maxBytes: Int,
    val maxSkew: Duration,
)

/**
 * The provider's inbound webhook. In this order, before anything of the body is read: the size (413), the signature
 * over the time and the exact bytes (401 `invalid_signature`, also for a time more than [InboundSettings.maxSkew] off),
 * the mailbox of the path token (404) and the flag of its firm (404). Then, in the firm's transaction: a repeat of a
 * provider message id makes nothing; a paused mailbox takes nothing; otherwise the message extends its thread (by
 * `inReplyTo`) or starts one, is stored with its personal fields sealed, and makes a `new` triage item; the first
 * message makes a mailbox in set-up live. Events carry ids only. Nothing of the message is logged.
 */
class InboundMailService(
    core: RecordCore,
    private val ports: InboundPorts,
    private val effects: InboundEffects,
    private val settings: InboundSettings,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val clock = core.clock
    private val signatures = WebhookSignatureCheck(ports.signature, settings.maxBytes, settings.maxSkew, clock)

    fun receive(call: InboundCall) {
        signatures.verify(call.signature, call.timestamp, call.body)
        val route = route(call.mailboxToken) ?: throw NotFoundException()
        if (!effects.flags.enabled(FeatureFlags.CONVERSATION, route.firmId.toString(), emptySet())) throw NotFoundException()
        val mail = ports.reader.read(call.body)
        transactions.inFirm(route.firmId) { take(route, mail, ThreadHint()) }
    }

    /**
     * Raw mail already routed to [route] (AF14), in the firm's transaction: the same rules as the webhook (a repeat
     * makes nothing, a paused mailbox takes nothing), with the thread, client and attachments [hint] brings. False
     * when nothing was made.
     */
    fun takeRouted(
        route: InboundRoute,
        mail: InboundMessage,
        hint: ThreadHint,
    ): Boolean = transactions.inFirm(route.firmId) { take(route, mail, hint) }

    private fun route(token: String): InboundRoute? {
        if (!TOKEN.matches(token)) return null
        val row = transactions.withoutFirm { ports.tokens.route(MailboxService.hashOf(token)) } ?: return null
        return InboundRoute(row.firmId, row.mailboxId)
    }

    private fun take(
        route: InboundRoute,
        mail: InboundMessage,
        hint: ThreadHint,
    ): Boolean {
        val firmId = route.firmId
        val mailbox =
            store.reader.findForUpdate(MailboxKind.table, firmId, route.mailboxId)?.let(store.rows::toModel) ?: throw NotFoundException()
        if (ports.messages.find(firmId, mail.providerMessageId) != null) return false
        if (!MailboxKind.receives(mailbox.status)) return false
        val now = clock.instant()
        val system = Caller.system(firmId)
        val thread = threadFor(system, mail, now, hint)
        val messageData = messageData(thread, mail)
        if (hint.filed.isNotEmpty()) {
            val list = messageData.putArray("attachments")
            hint.filed.forEach {
                list
                    .addObject()
                    .put("documentId", it.documentId.toString())
                    .put("mimeType", it.mimeType)
                    .put("sizeBytes", it.sizeBytes)
            }
        }
        val message = insert(system, NewRecord(MessageKind, thread.clientId, messageData, messageSecrets(mail)), now)
        val item =
            insert(system, NewRecord(TriageItemKind, thread.clientId, itemData(route, thread, message, mail), itemSecrets(mail)), now)
        val attachments = hint.attachmentsJson ?: effects.json.writeValueAsString(mail.attachments)
        ports.messages.add(InboundMessageRow(firmId, mail.providerMessageId, mailbox.id, thread.id, message.id, item.id, attachments, now))
        received(system, mailbox, mail.receivedAt, now)
        effects.events.messageReceived(null, MessageFacts(firmId, message.id, thread.id, thread.clientId, EMAIL))
        effects.events.triageItemCreated(null, firmId, item.id, EMAIL)
        effects.hooks.cover.mailReceived(MailArrival(mailbox, thread, item, mail))
        effects.hooks.replies.threaded(firmId, thread.id, (listOfNotNull(mail.inReplyTo) + hint.answers).distinct())
        hint.afterTaken(thread.id)
        return true
    }

    /** The thread of the message [InboundMessage.inReplyTo] answers (one more message, one more unread), else a new one. */
    private fun threadFor(
        system: Caller,
        mail: InboundMessage,
        now: Instant,
        hint: ThreadHint,
    ): StoredRecord {
        val firmId = system.firmId
        val threadId = hint.threadId ?: mail.inReplyTo?.let { ports.messages.find(firmId, it) }?.threadId
        val existing = threadId?.let { store.reader.findForUpdate(ThreadKind.table, firmId, it) }?.let(store.rows::toModel)
        if (existing == null) {
            val data =
                effects.json
                    .createObjectNode()
                    .put(CHANNEL, EMAIL)
                    .put(MESSAGE_COUNT, 1)
                    .put(UNREAD_COUNT, 1)
            val entities = data.putArray(ENTITY_IDS)
            hint.match?.entityId?.let { entities.add(it.toString()) }
            data.put(LAST_MESSAGE_AT, mail.receivedAt.toString())
            ThreadWaiting.messageAdded(data, mail.receivedAt, incoming = true)
            mail.subject?.takeIf { it.isNotBlank() }?.let { data.put(ThreadKind.SUBJECT_INDEX, effects.sealed.textIndex(it)) }
            val thread = insert(system, NewRecord(ThreadKind, hint.match?.clientId, data, mapOf(SUBJECT to mail.subject)), now)
            effects.hooks.threads.changed(null, null, thread)
            return thread
        }
        val data = existing.data.deepCopy()
        data.put(MESSAGE_COUNT, data.path(MESSAGE_COUNT).asInt(0) + 1)
        data.put(UNREAD_COUNT, data.path(UNREAD_COUNT).asInt(0) + 1)
        data.put(LAST_MESSAGE_AT, mail.receivedAt.toString())
        val waiting = ThreadWaiting.messageAdded(data, mail.receivedAt, incoming = true)
        val updated = existing.copy(version = existing.version + 1, data = data, updatedAt = now)
        store.writer.update(ThreadKind.table, store.rows.toRow(updated))
        store.activity.add(
            RecordRef(firmId, ThreadKind.type, existing.id),
            HistoryLine(now, system.actorId, HistoryKind.SYSTEM, changes = listOf(MESSAGE_COUNT, UNREAD_COUNT, LAST_MESSAGE_AT) + waiting),
        )
        return updated
    }

    private fun messageData(
        thread: StoredRecord,
        mail: InboundMessage,
    ): ObjectNode =
        effects.json
            .createObjectNode()
            .put(THREAD_ID, thread.id.toString())
            .put("direction", "in")
            .put(CHANNEL, EMAIL)
            .put("authorKind", "external")
            .put("sentAt", mail.receivedAt.toString())

    private fun messageSecrets(mail: InboundMessage): Map<String, Any?> = mapOf(BODY to mail.text.orEmpty())

    private fun itemData(
        route: InboundRoute,
        thread: StoredRecord,
        message: StoredRecord,
        mail: InboundMessage,
    ): ObjectNode {
        val data =
            effects.json
                .createObjectNode()
                .put("mailboxId", route.mailboxId.toString())
                .put(THREAD_ID, thread.id.toString())
                .put("messageId", message.id.toString())
                .put("receivedAt", mail.receivedAt.toString())
                .put("attachmentCount", mail.attachments.size)
                .put(TriageItemKind.PRIORITY, NORMAL)
                .put(SENDER_INDEX, effects.sealed.addressIndex(mail.from))
        thread.clientId?.let { data.put(TriageItemKind.CLIENT_ID, it.toString()) }
        thread.data
            .path(ENTITY_IDS)
            .firstOrNull()
            ?.let { data.put(TriageItemKind.ENTITY_ID, it.asText()) }
        return data
    }

    private fun itemSecrets(mail: InboundMessage): Map<String, Any?> =
        mapOf(TriageItemKind.SUBJECT to mail.subject, TriageItemKind.FROM_ADDRESS to mail.from.trim())

    /** The mailbox's last arrival (a read-only field: no new version); the first message makes it live. */
    private fun received(
        system: Caller,
        mailbox: StoredRecord,
        receivedAt: Instant,
        now: Instant,
    ) {
        val data = mailbox.data.deepCopy().put(MailboxKind.LAST_RECEIVED_AT, receivedAt.toString())
        if (!MailboxKind.goesLiveOnMail(mailbox.status)) {
            store.writer.update(MailboxKind.table, store.rows.toRow(mailbox.copy(data = data)))
            return
        }
        val move = MailboxKind.arrival.move(mailbox.status, MailboxKind.LIVE, Unit)
        val live = mailbox.copy(version = mailbox.version + 1, status = move.to, data = data, updatedAt = now)
        store.writer.update(MailboxKind.table, store.rows.toRow(live))
        store.activity.add(
            RecordRef(system.firmId, MailboxKind.type, mailbox.id),
            HistoryLine(now, system.actorId, HistoryKind.TRANSITION, from = mailbox.status, to = move.to),
        )
    }

    /** Stores a new record made by the system, its sealed fields and its `created` history line. */
    private fun insert(
        system: Caller,
        new: NewRecord,
        now: Instant,
    ): StoredRecord {
        val kind = new.kind
        val record = StoredRecord(UUID.randomUUID(), system.firmId, new.clientId, 1, kind.initialStatus, new.data, now, now)
        store.writer.insert(kind.table, store.rows.toRow(record))
        effects.sealed.seal(kind, system.firmId, record.id, new.secrets)
        store.activity.add(RecordRef(system.firmId, kind.type, record.id), HistoryLine(now, system.actorId, HistoryKind.CREATED))
        return record
    }

    private companion object {
        val TOKEN = Regex("^[A-Za-z0-9_-]{32,128}$")
        const val EMAIL = "email"
        const val NORMAL = "normal"
        const val CHANNEL = "channel"
        const val THREAD_ID = "threadId"
        const val SUBJECT = "subject"
        const val BODY = "body"
        const val ENTITY_IDS = "entityIds"
        const val MESSAGE_COUNT = "messageCount"
        const val UNREAD_COUNT = "unreadCount"
        const val LAST_MESSAGE_AT = "lastMessageAt"
        const val SENDER_INDEX = "senderIndex"
    }
}
