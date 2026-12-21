package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.event.ConversationEventRecorder
import bg.taxfiller.conversation.event.SearchDocFacts
import bg.taxfiller.conversation.model.FeatureFlags
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.model.ThreadKind

/**
 * Tells the firm search (AX12, `search.doc.*.v1`) that a thread exists, in the transaction of the change. A thread has
 * no label the search may hold: its subject is sealed here and never leaves the service, so the entry names the thread
 * by kind alone ([LABEL], a fixed neutral word), its client group and its state (`open`, `archived`). Message bodies,
 * addresses, comments and counters never go. Announced when the thread is first filed to a client group (an unfiled
 * thread has no client yet, so nobody could be refused it by a restriction: it is not announced), and again when its
 * client group or its state changes; a removal is sent only for one that was announced. The client group travels with
 * every entry, so insights-service shows a restricted client's thread to the members who may see that client only.
 */
class ThreadSearchFeed(
    private val events: ConversationEventRecorder,
    private val flags: FeatureFlags,
) {
    /** [before] is null for a new thread, [after] null for a deleted one; [actorId] null when the system acted. */
    fun changed(
        actorId: String?,
        before: StoredRecord?,
        after: StoredRecord?,
    ) {
        val firm = (after ?: before)?.firmId ?: return
        if (!flags.enabled(FeatureFlags.CONVERSATION_SEARCH, firm.toString(), emptySet())) return
        if (after == null) {
            before?.takeIf { it.clientId != null }?.let { events.searchDocRemoved(actorId, it.firmId, facts(it, null)) }
            return
        }
        if (after.clientId == null) return
        if (before == null || before.clientId != after.clientId || before.status != after.status) {
            events.searchDocUpserted(actorId, after.firmId, facts(after, LABEL))
        }
    }

    private fun facts(
        thread: StoredRecord,
        label: String?,
    ) = SearchDocFacts(ThreadKind.type, thread.id, thread.clientId, thread.status, label)

    companion object {
        /** The one neutral label of every thread entry: the kind, never a subject. */
        const val LABEL = "Conversation"
    }
}
