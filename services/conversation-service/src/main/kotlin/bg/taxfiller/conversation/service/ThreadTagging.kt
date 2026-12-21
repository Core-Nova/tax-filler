package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.AttachmentFiler
import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.MessageKind
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.model.ThreadKind
import bg.taxfiller.conversation.model.TriageItemKind
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordRef
import com.fasterxml.jackson.databind.node.ArrayNode
import java.time.Clock
import java.util.UUID

/**
 * Filing a triage item tags its thread: the thread and its messages move to the item's client group (who may see them
 * follows), and the item's entity joins the thread's entity tags. Later mail in the thread arrives already filed. The
 * thread's attachments follow too (AF14a): each file document-service holds for them is given the client (and entity); one
 * that could not be moved leaves the thread's `attachmentsPending`, and filing again tries again.
 */
class ThreadTagging(
    private val store: RecordStore,
    private val clock: Clock,
    private val feed: ThreadSearchFeed,
    private val filer: AttachmentFiler = AttachmentFiler { _, _ -> null },
) {
    fun tag(
        caller: Caller,
        item: StoredRecord,
    ) {
        val threadId = uuidIn(item.data, TriageItemKind.THREAD_ID) ?: return
        val thread = store.reader.findForUpdate(ThreadKind.table, caller.firmId, threadId)?.let(store.rows::toModel) ?: return
        val data = thread.data.deepCopy()
        item.clientId?.let { data.put(TriageItemKind.CLIENT_ID, it.toString()) }
        val entityId = item.data.path(TriageItemKind.ENTITY_ID).asText("")
        val tags = (data.get(ENTITY_IDS) as? ArrayNode) ?: data.putArray(ENTITY_IDS)
        if (entityId.isNotEmpty() && tags.none { it.asText() == entityId }) tags.add(entityId)
        val pending = item.clientId?.let { placeAttachments(caller, thread, it, entityId.takeIf { e -> e.isNotEmpty() }) }
        if (pending != null) {
            if (pending > 0) data.put(PENDING, pending) else data.remove(PENDING)
        }
        val changes = MergePatch.changedFields(thread.data, data)
        if (changes.isEmpty() && thread.clientId == item.clientId) return
        val now = clock.instant()
        val filed = thread.copy(clientId = item.clientId, version = thread.version + 1, data = data, updatedAt = now)
        store.writer.update(ThreadKind.table, store.rows.toRow(filed))
        feed.changed(caller.actorId, thread, filed)
        store.activity.add(
            RecordRef(caller.firmId, ThreadKind.type, thread.id),
            HistoryLine(now, caller.actorId, HistoryKind.EDITED, changes = changes),
        )
        store.reader
            .withField(MessageKind.table, caller.firmId, TriageItemKind.THREAD_ID, thread.id.toString())
            .map(store.rows::toModel)
            .filter { it.clientId != item.clientId }
            .forEach { store.writer.update(MessageKind.table, store.rows.toRow(it.copy(clientId = item.clientId))) }
    }

    /** Moves the files of the thread's messages to the client group; how many could not be moved now. */
    private fun placeAttachments(
        caller: Caller,
        thread: StoredRecord,
        clientId: UUID,
        entityId: String?,
    ): Int {
        val entity = entityId?.let { runCatching { UUID.fromString(it) }.getOrNull() }
        val documents =
            store.reader
                .withField(MessageKind.table, caller.firmId, TriageItemKind.THREAD_ID, thread.id.toString())
                .map(store.rows::toModel)
                .flatMap { message -> message.data.path(ATTACHMENTS).mapNotNull { it.path(DOCUMENT_ID).asText(null) } }
                .mapNotNull { runCatching { UUID.fromString(it) }.getOrNull() }
                .distinct()
        val now = documents.take(MAX_PLACED).count { !filer.place(caller.firmId, it, clientId, entity) }
        return now + (documents.size - minOf(documents.size, MAX_PLACED))
    }

    private companion object {
        const val ATTACHMENTS = "attachments"
        const val DOCUMENT_ID = "documentId"
        const val PENDING = "attachmentsPending"
        const val MAX_PLACED = 100
        const val ENTITY_IDS = "entityIds"
    }
}
