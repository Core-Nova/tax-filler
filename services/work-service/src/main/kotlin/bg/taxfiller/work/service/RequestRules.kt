package bg.taxfiller.work.service

import bg.taxfiller.work.event.ClientRecordFacts
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.RecordChange
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.RequestKind
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.model.WorkPermissions
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ArrayNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/**
 * Document requests: of a client group the caller may write (a hidden restricted client is 400 `not_found` on
 * `clientId`), optionally for a job of the same client (`not_job_client`). The server keeps each item's id, whether
 * it arrived and its document: an edit names an item by its `id` to keep it, an item without a known id is new. The
 * items of a complete or cancelled request no longer change (`closed`). Made or reopened: `work.request.sent.v1`;
 * the last item in: `work.request.completed.v1`. Every change recounts the job's `documents`.
 */
class RequestRules(
    private val clients: ClientReferences,
    private val store: RecordStore,
    private val events: WorkEventRecorder,
    private val documents: JobDocuments,
    private val json: ObjectMapper,
) : RecordRules {
    override val type = RequestKind.type

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data.deepCopy()
        val clientId = uuidIn(data, RecordRules.CLIENT_ID) ?: throw ValidationFailedException(RecordRules.CLIENT_ID, "required")
        clients.requireSameClient(draft.before, clientId)
        clients.requireClient(draft.caller, clientId, WorkPermissions.JOB_WRITE)
        uuidIn(data, JOB_ID)?.let { requireJobOf(draft, it, clientId) }
        data.path(CHANNELS).forEach { if (it.asText() !in CHANNEL_KEYS) throw ValidationFailedException(CHANNELS, "invalid") }
        val items = items(draft.before, data.path(RequestKind.ITEMS))
        val before = draft.before
        if (before != null && before.status !in RequestKind.OPEN && items != before.data.path(RequestKind.ITEMS)) {
            throw ValidationFailedException(RequestKind.ITEMS, "closed")
        }
        data.set<JsonNode>(RequestKind.ITEMS, items)
        return data
    }

    override fun saved(change: RecordChange) {
        val before = change.before
        val after = change.after
        if (after != null) {
            val facts = ClientRecordFacts(after.firmId, after.id, after.clientId!!)
            val sent = after.status == RequestKind.SENT && (before == null || before.status == RequestKind.CANCELLED)
            if (sent) events.requestSent(change.caller.eventActorId, facts)
            if (after.status == RequestKind.COMPLETE && before?.status != RequestKind.COMPLETE) {
                events.requestCompleted(change.caller.eventActorId, facts)
            }
        }
        listOfNotNull(before, after)
            .mapNotNull { uuidIn(it.data, JOB_ID) }
            .distinct()
            .forEach { documents.recount(change.caller, it) }
    }

    private fun requireJobOf(
        draft: Draft,
        jobId: UUID,
        clientId: UUID,
    ) {
        val job = store.reader.find(RecordTables.JOB, draft.caller.firmId, jobId) ?: throw ValidationFailedException(JOB_ID, "not_found")
        if (job.clientId != clientId) throw ValidationFailedException(RecordRules.CLIENT_ID, "not_job_client")
    }

    /** The items as stored: a known id keeps its arrival and document, anything else is a new item not yet received. */
    private fun items(
        before: StoredRecord?,
        wanted: JsonNode,
    ): ArrayNode {
        val known =
            before
                ?.data
                ?.path(RequestKind.ITEMS)
                ?.associateBy { it.path(ID).asText() }
                .orEmpty()
        val items = json.createArrayNode()
        wanted.forEach { item ->
            val kept = known[item.path(ID).asText("")]
            val stored = json.createObjectNode()
            stored.put(ID, kept?.path(ID)?.asText() ?: UUID.randomUUID().toString())
            stored.put(TITLE, item.path(TITLE).asText())
            stored.put(RECEIVED, kept?.path(RECEIVED)?.asBoolean(false) ?: false)
            kept?.path(DOCUMENT_ID)?.takeIf { it.isTextual }?.let { stored.put(DOCUMENT_ID, it.asText()) }
            items.add(stored)
        }
        return items
    }

    companion object {
        const val ID = "id"
        const val TITLE = "title"
        const val RECEIVED = "received"
        const val DOCUMENT_ID = "documentId"
        const val JOB_ID = "jobId"
        const val CHANNELS = "channels"
        val CHANNEL_KEYS = setOf("portal", "email", "viber", "sms")
    }
}
