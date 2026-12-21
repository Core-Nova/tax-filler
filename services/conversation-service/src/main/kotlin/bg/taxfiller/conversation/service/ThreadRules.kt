package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.MessageKind
import bg.taxfiller.conversation.model.RecordChange
import bg.taxfiller.conversation.model.RecordFieldNames
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.model.ThreadKind
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import com.fasterxml.jackson.databind.node.ArrayNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Clock
import java.time.Instant
import java.util.UUID

/**
 * Threads: an edit keeps the entity tags without repeats and re-indexes the subject (`q` matches the whole subject
 * through `subjectIndex`, never the text). The client group is the stored one: it moves only by filing a triage item.
 */
class ThreadRules(
    private val sealed: SealedFields,
    private val feed: ThreadSearchFeed,
) : RecordRules {
    override val type = ThreadKind.type

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data.deepCopy()
        val tags = data.get(ThreadKind.ENTITY_IDS) as? ArrayNode
        if (tags != null) {
            val distinct = tags.map { it.asText() }.distinct()
            tags.removeAll()
            distinct.forEach(tags::add)
        }
        val subject = data.path(ThreadKind.SUBJECT).asText("")
        if (subject.isBlank()) data.remove(ThreadKind.SUBJECT_INDEX) else data.put(ThreadKind.SUBJECT_INDEX, sealed.textIndex(subject))
        return data
    }

    override fun clientIdOf(draft: Draft): UUID? = draft.before?.clientId

    /** The firm search hears of a thread whose client group or state changed (AX12; a subject is never sent). */
    override fun saved(change: RecordChange) = feed.changed(change.caller.actorId, change.before, change.after)
}

/**
 * Messages: marking one read or unread moves its thread's `unreadCount` with it (the firm's shared read state).
 * Messages are never edited or deleted.
 */
class MessageRules(
    private val counters: ThreadCounters,
) : RecordRules {
    override val type = MessageKind.type

    override fun saved(change: RecordChange) {
        val before = change.before ?: return
        val after = change.after ?: return
        val delta =
            when {
                before.status == MessageKind.RECEIVED && after.status == MessageKind.READ -> -1
                before.status == MessageKind.READ && after.status == MessageKind.RECEIVED -> 1
                else -> return
            }
        val threadId = uuidIn(after.data, RecordFieldNames.THREAD_ID) ?: return
        counters.unreadChanged(change.caller, threadId, delta)
    }
}

/**
 * A thread's counters follow its messages: one more message (and one more unread when it came from outside), the time
 * of the latest, and the read state. A new message reopens an archived thread. Each change is one more version and a
 * `system` history line naming the counters, in the caller's transaction.
 */
class ThreadCounters(
    private val store: RecordStore,
    private val clock: Clock,
    private val feed: ThreadSearchFeed,
) {
    fun messageAdded(
        caller: Caller,
        thread: StoredRecord,
        at: Instant,
        unread: Boolean,
    ): StoredRecord {
        val data = thread.data.deepCopy()
        data.put(ThreadKind.MESSAGE_COUNT, data.path(ThreadKind.MESSAGE_COUNT).asInt(0) + 1)
        data.put(ThreadKind.LAST_MESSAGE_AT, at.toString())
        val changes = mutableListOf(ThreadKind.LAST_MESSAGE_AT, ThreadKind.MESSAGE_COUNT)
        changes += ThreadWaiting.messageAdded(data, at, incoming = unread) // AF13: who owes the next answer
        if (unread) {
            data.put(ThreadKind.UNREAD_COUNT, data.path(ThreadKind.UNREAD_COUNT).asInt(0) + 1)
            changes += ThreadKind.UNREAD_COUNT
        }
        val now = clock.instant()
        if (thread.status != ThreadKind.OPEN) ThreadKind.arrival.move(thread.status, ThreadKind.OPEN, Unit)
        val updated = thread.copy(version = thread.version + 1, status = ThreadKind.OPEN, data = data, updatedAt = now)
        store.writer.update(ThreadKind.table, store.rows.toRow(updated))
        val line =
            if (thread.status != ThreadKind.OPEN) {
                HistoryLine(now, caller.actorId, HistoryKind.TRANSITION, from = thread.status, to = ThreadKind.OPEN, changes = changes)
            } else {
                HistoryLine(now, caller.actorId, HistoryKind.SYSTEM, changes = changes)
            }
        store.activity.add(RecordRef(caller.firmId, ThreadKind.type, thread.id), line)
        feed.changed(caller.actorId, thread, updated)
        return updated
    }

    fun unreadChanged(
        caller: Caller,
        threadId: UUID,
        delta: Int,
    ) {
        val thread = store.reader.findForUpdate(ThreadKind.table, caller.firmId, threadId)?.let(store.rows::toModel) ?: return
        val data = thread.data.deepCopy()
        data.put(ThreadKind.UNREAD_COUNT, (data.path(ThreadKind.UNREAD_COUNT).asInt(0) + delta).coerceAtLeast(0))
        val now = clock.instant()
        store.writer.update(ThreadKind.table, store.rows.toRow(thread.copy(version = thread.version + 1, data = data, updatedAt = now)))
        store.activity.add(
            RecordRef(caller.firmId, ThreadKind.type, thread.id),
            HistoryLine(now, caller.actorId, HistoryKind.SYSTEM, changes = listOf(ThreadKind.UNREAD_COUNT)),
        )
    }

    /** A new chat thread of [clientId] (no subject, no messages yet), with its `created` line. */
    fun newChatThread(
        caller: Caller,
        clientId: UUID,
        data: ObjectNode,
    ): StoredRecord {
        data.put(ThreadKind.CHANNEL, ThreadKind.CHAT).put(RecordRules.CLIENT_ID, clientId.toString())
        data.put(ThreadKind.MESSAGE_COUNT, 0).put(ThreadKind.UNREAD_COUNT, 0).putArray(ThreadKind.ENTITY_IDS)
        val now = clock.instant()
        val thread = StoredRecord(UUID.randomUUID(), caller.firmId, clientId, 1, ThreadKind.initialStatus, data, now, now)
        store.writer.insert(ThreadKind.table, store.rows.toRow(thread))
        store.activity.add(RecordRef(caller.firmId, ThreadKind.type, thread.id), HistoryLine(now, caller.actorId, HistoryKind.CREATED))
        feed.changed(caller.actorId, null, thread)
        return thread
    }
}
