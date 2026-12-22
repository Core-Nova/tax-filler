package bg.taxfiller.work.service

import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.records.Transition
import bg.taxfiller.work.event.ClientRecordFacts
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.RecordChange
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.RequestKind
import bg.taxfiller.work.model.RequestLineFields
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TransitionContext
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.model.WorkPermissions
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ArrayNode
import com.fasterxml.jackson.databind.node.JsonNodeFactory
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Clock
import java.time.LocalDate
import java.util.UUID

/**
 * Document requests: of a client group the caller may write (a hidden restricted client is 400 `not_found` on
 * `clientId`), optionally for a job of the same client (`not_job_client`). The server keeps each item's id, whether
 * it arrived and its document: an edit names an item by its `id` to keep it, an item without a known id is new. The
 * items of a complete or cancelled request no longer change (`closed`). Made or reopened: `work.request.sent.v1`;
 * the last required line in: `work.request.completed.v1`. Every change recounts the job's `documents`.
 *
 * AF09: a line may name a firm-file [KINDS] kind, a month or year, a note and whether it is required (a request needs
 * at least one required line, `no_required_line`). `sentOn` is the day it went out (made or reopened); with
 * `firm.document_requests` on, going out and completing move the linked job through [JobClientWait].
 */
class RequestRules(
    private val clients: ClientReferences,
    private val store: RecordStore,
    private val events: WorkEventRecorder,
    private val links: RequestJobLinks,
    private val clock: Clock,
) : RecordRules {
    override val type = RequestKind.type

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data.deepCopy()
        val clientId = uuidIn(data, RecordRules.CLIENT_ID) ?: throw ValidationFailedException(RecordRules.CLIENT_ID, "required")
        clients.requireSameClient(draft.before, clientId)
        clients.requireClient(draft.caller, clientId, WorkPermissions.JOB_WRITE)
        uuidIn(data, JOB_ID)?.let { requireJobOf(draft, it, clientId) }
        data.path(CHANNELS).forEach { if (it.asText() !in CHANNEL_KEYS) throw ValidationFailedException(CHANNELS, "invalid") }
        val items = items(draft.before, data.path(RequestKind.ITEMS), trusted = draft.caller.principal == null)
        val before = draft.before
        if (before != null && before.status !in RequestKind.OPEN && items != before.data.path(RequestKind.ITEMS)) {
            throw ValidationFailedException(RequestKind.ITEMS, "closed")
        }
        if (items.none { it.path(REQUIRED).asBoolean(true) }) throw ValidationFailedException(RequestKind.ITEMS, "no_required_line")
        data.set<JsonNode>(RequestKind.ITEMS, items)
        if (before == null) data.put(RequestKind.SENT_ON, today().toString())
        return data
    }

    /** A reopened request goes out again: its day is today, the scheduled reminders start over. */
    override fun moving(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): ObjectNode {
        val data = context.record.data.deepCopy()
        if (move.to == RequestKind.SENT) {
            data.put(RequestKind.SENT_ON, today().toString())
            data.put(RequestKind.AUTO_REMINDERS, 0)
            data.remove(RequestKind.LAST_REMINDER_ON)
        }
        return data
    }

    private fun today(): LocalDate = LocalDate.ofInstant(clock.instant(), AbsenceCover.FIRM_ZONE)

    override fun saved(change: RecordChange) {
        val before = change.before
        val after = change.after
        if (after == null) {
            before?.let { uuidIn(it.data, JOB_ID) }?.let { links.documents.recount(change.caller, it) }
            return
        }
        val facts = ClientRecordFacts(after.firmId, after.id, after.clientId!!, uuidIn(after.data, RequestKind.CASE_ID))
        val sent = after.status == RequestKind.SENT && (before == null || before.status == RequestKind.CANCELLED)
        if (sent) events.requestSent(change.caller.eventActorId, facts)
        val complete = after.status == RequestKind.COMPLETE && before?.status != RequestKind.COMPLETE
        if (complete) events.requestCompleted(change.caller.eventActorId, facts)
        listOfNotNull(before, after)
            .mapNotNull { uuidIn(it.data, JOB_ID) }
            .distinct()
            .forEach { links.documents.recount(change.caller, it) }
        uuidIn(after.data, JOB_ID)?.let { job ->
            if (sent) links.waiting.requestSent(after.firmId, job)
            if (complete) links.waiting.requestComplete(after.firmId, job)
        }
    }

    private fun requireJobOf(
        draft: Draft,
        jobId: UUID,
        clientId: UUID,
    ) {
        val job = store.reader.find(RecordTables.JOB, draft.caller.firmId, jobId) ?: throw ValidationFailedException(JOB_ID, "not_found")
        if (job.clientId != clientId) throw ValidationFailedException(RecordRules.CLIENT_ID, "not_job_client")
    }

    /**
     * The items as stored: a known id keeps its arrival, document and the server's line fields (AF58: state, document
     * type, copy, source, texts, note, reason), anything else is a new item not yet received. Only the system ([trusted],
     * the return's sync) brings a new item's id and server fields along.
     */
    private fun items(
        before: StoredRecord?,
        wanted: JsonNode,
        trusted: Boolean,
    ): ArrayNode {
        val known =
            before
                ?.data
                ?.path(RequestKind.ITEMS)
                ?.associateBy { it.path(ID).asText() }
                .orEmpty()
        val items = JsonNodeFactory.instance.arrayNode()
        wanted.forEach { item ->
            val kept = known[item.path(ID).asText("")]
            val stored = JsonNodeFactory.instance.objectNode()
            val ownId = item.path(ID).takeIf { trusted && it.isTextual }?.asText()
            stored.put(ID, kept?.path(ID)?.asText() ?: ownId ?: UUID.randomUUID().toString())
            stored.put(TITLE, item.path(TITLE).asText())
            LINE_TEXT.forEach { key ->
                item.path(key).takeIf { it.isTextual && it.asText().isNotBlank() }?.let { stored.put(key, it.asText()) }
            }
            if (item.path(REQUIRED).isBoolean) stored.put(REQUIRED, item.path(REQUIRED).asBoolean())
            stored.put(RECEIVED, kept?.path(RECEIVED)?.asBoolean(false) ?: false)
            kept?.path(DOCUMENT_ID)?.takeIf { it.isTextual }?.let { stored.put(DOCUMENT_ID, it.asText()) }
            (kept ?: item.takeIf { trusted })?.let { serverFields(it, stored) }
            items.add(stored)
        }
        return items
    }

    private fun serverFields(
        from: JsonNode,
        to: ObjectNode,
    ) {
        RequestLineFields.SERVER
            .mapNotNull { key -> from.get(key)?.takeUnless { it.isNull }?.let { key to it } }
            .forEach { (key, value) -> to.set<JsonNode>(key, value) }
    }

    companion object {
        const val ID = "id"
        const val TITLE = "title"
        const val REQUIRED = "required"
        val LINE_TEXT = listOf("kind", "period", "note")
        const val RECEIVED = "received"
        const val DOCUMENT_ID = "documentId"
        const val JOB_ID = "jobId"
        const val CHANNELS = "channels"
        val CHANNEL_KEYS = setOf("portal", "email", "viber", "sms")
    }
}
