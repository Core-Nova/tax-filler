package bg.taxfiller.conversation.service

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

/**
 * Filing a triage item tags its thread: the thread and its messages move to the item's client group (who may see them
 * follows), and the item's entity joins the thread's entity tags. Later mail in the thread arrives already filed.
 */
class ThreadTagging(
    private val store: RecordStore,
    private val clock: Clock,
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
        val changes = MergePatch.changedFields(thread.data, data)
        if (changes.isEmpty() && thread.clientId == item.clientId) return
        val now = clock.instant()
        store.writer.update(
            ThreadKind.table,
            store.rows.toRow(thread.copy(clientId = item.clientId, version = thread.version + 1, data = data, updatedAt = now)),
        )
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

    private companion object {
        const val ENTITY_IDS = "entityIds"
    }
}
