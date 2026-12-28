package bg.taxfiller.work.service

import bg.taxfiller.messaging.DocumentEvents
import bg.taxfiller.messaging.DocumentReceived
import bg.taxfiller.messaging.RecipientAudience
import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.TransitionNotAllowedException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.event.LineChangeFacts
import bg.taxfiller.work.event.NotifyCommand
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.LineChangeReason
import bg.taxfiller.work.model.LineState
import bg.taxfiller.work.model.RecordView
import bg.taxfiller.work.model.RequestKind
import bg.taxfiller.work.model.RequestLineFields
import bg.taxfiller.work.model.RequestProgress
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TransitionContext
import bg.taxfiller.work.repository.ConsumedEvents
import bg.taxfiller.work.repository.PortalDirectory
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.LocalDate
import java.util.UUID

/** What the item commands use besides the record core: the writer, the portal contacts, events, handled events, flags. */
data class RequestItemPorts(
    val writer: RequestWriter,
    val portal: PortalDirectory,
    val events: WorkEventRecorder,
    val consumed: ConsumedEvents,
    val flags: FeatureFlags,
)

/**
 * The two commands of a document request besides the record pattern: an item arrived (`/items/{itemId}/received`,
 * with `If-Match`) and a reminder to the client (`/remind`). Items arrive only while the request is open (sent,
 * viewed or partial; otherwise 409 `transition_not_allowed`): the first makes it `partial`, the last `complete`. A
 * reminder counts in `data.reminders` and asks notification-service (`notify.requested`, event key
 * `work.request.reminder`) to tell the client group's portal contacts who may upload. Both write a history line.
 *
 * AF58 (flag `portal.return_documents`): a file in moves the line to `sent` (also from `rejected`, `dont_have` and
 * `not_available_yet`; a withdrawn line takes none) and writes `work.request.item_changed.v1` (reason `upload`).
 */
class RequestItemService(
    core: RecordCore,
    private val ports: RequestItemPorts,
) {
    private val transactions = core.transactions
    private val views = core.views
    private val clock = core.clock
    private val writer = ports.writer
    private val store = core.store

    fun received(
        caller: Caller,
        id: UUID,
        itemId: UUID,
        ifMatch: String?,
        documentId: UUID?,
    ): RecordView =
        transactions.inFirm(caller.firmId) {
            val current = writer.locked(caller, id)
            IfMatch.require(ifMatch, current.version)
            val item = itemOf(current, itemId) ?: throw NotFoundException()
            if (current.status !in RequestKind.OPEN) throw TransitionNotAllowedException(current.status, RequestKind.COMPLETE)
            if (LineState.of(item) == LineState.WITHDRAWN) throw TransitionNotAllowedException(LineState.WITHDRAWN, LineState.SENT)
            val already = item.path(RequestLineFields.RECEIVED).asBoolean(false)
            val sameDocument = documentId == null || item.path(RequestLineFields.DOCUMENT_ID).asText("") == documentId.toString()
            if (already && sameDocument) return@inFirm views.view(RequestKind, caller, current)
            views.view(RequestKind, caller, receive(caller, current, itemId, documentId))
        }

    /**
     * `document.received`: a firm file arrived for request item [DocumentReceived.requestItemId]. The item is marked
     * received with the file's id, as the system, only when the item belongs to an open request of the same firm and
     * client group, and is not received yet. Anything else (another client, no such item, a closed request, an item
     * already in, a withdrawn line, a redelivery) changes nothing; a request is never moved for an event it does not
     * match. Handled once per firm (`consumed_event`); nothing for a firm with `firm.work` off.
     */
    fun documentReceived(event: DocumentReceived) {
        val clientId = event.clientId
        if (clientId == null || !ports.flags.enabled(FeatureFlags.WORK, event.firmId.toString(), emptySet())) return
        transactions.inFirm(event.firmId) {
            if (ports.consumed.firstTime(event.firmId, event.eventId, DocumentEvents.RECEIVED, clock.instant())) {
                fileAgainstItem(event, clientId)
            }
        }
    }

    private fun fileAgainstItem(
        event: DocumentReceived,
        clientId: UUID,
    ) {
        val rows = store.reader.withItem(RequestKind.table, event.firmId, clientId, event.requestItemId)
        val row = rows.singleOrNull() ?: return
        val system = Caller.system(event.firmId)
        val current = writer.locked(system, row.id)
        val item = itemOf(current, event.requestItemId) ?: return
        val taken = item.path(RequestLineFields.RECEIVED).asBoolean(false) || LineState.of(item) == LineState.WITHDRAWN
        if (taken || current.status !in RequestKind.OPEN) return
        receive(system, current, event.requestItemId, event.documentId)
    }

    /**
     * Reminds the client group. By hand it counts in `reminders`; [scheduled] (the sweep, AF09) counts in
     * `autoReminders` instead, so the cadence is not moved by someone's nudge. Both note the day in `lastReminderOn`.
     * False when a scheduled one finds the request reminded today already: two replicas sweep at the same moment.
     * [eventKey] is `work.request.reminder`, or `work.request.missing` for a return's request (AF58).
     */
    fun remind(
        caller: Caller,
        id: UUID,
        scheduled: Boolean = false,
        eventKey: String = REMINDER_KEY,
    ): Boolean =
        transactions.inFirm(caller.firmId) {
            val current = writer.locked(caller, id)
            val today = LocalDate.ofInstant(clock.instant(), AbsenceCover.FIRM_ZONE).toString()
            if (scheduled && current.data.path(RequestKind.LAST_REMINDER_ON).asText("") == today) return@inFirm false
            if (current.status !in RequestKind.OPEN) throw TransitionNotAllowedException(current.status, REMIND)
            val counter = if (scheduled) RequestKind.AUTO_REMINDERS else RequestKind.REMINDERS
            val data = current.data.deepCopy().put(counter, current.data.path(counter).asInt(0) + 1)
            data.put(RequestKind.LAST_REMINDER_ON, today)
            writer.save(caller, current, current.status, data)
            notifyContacts(caller, current, eventKey)
            true
        }

    /** `notify.requested` [eventKey] to the request's client contacts who may upload; refs `requestId` and `clientId`. */
    fun notifyContacts(
        caller: Caller,
        request: StoredRecord,
        eventKey: String,
    ) {
        val clientId = request.clientId!!
        val recipients = ports.portal.contacts(caller.firmId, clientId, UPLOAD)
        val refs = mapOf(REQUEST_ID to request.id.toString(), CLIENT_ID to clientId.toString())
        ports.events.notifyRequested(
            caller.eventActorId,
            NotifyCommand(caller.firmId, eventKey, recipients, refs, RecipientAudience.CONTACT),
        )
    }

    private fun receive(
        caller: Caller,
        current: StoredRecord,
        itemId: UUID,
        documentId: UUID?,
    ): StoredRecord {
        val data = current.data.deepCopy()
        val items = data.path(RequestKind.ITEMS)
        val lines = ports.flags.enabled(FeatureFlags.RETURN_DOCUMENTS, caller.firmId.toString(), emptySet())
        val item = items.filterIsInstance<ObjectNode>().first { it.path(RequestLineFields.ID).asText() == itemId.toString() }
        val from = LineState.of(item)
        item.put(RequestLineFields.RECEIVED, true)
        documentId?.let { item.put(RequestLineFields.DOCUMENT_ID, it.toString()) }
        if (lines) {
            item.put(RequestLineFields.STATE, LineState.SENT)
            item.remove(RequestLineFields.REJECT_REASON)
        }
        val target = if (RequestProgress.complete(items)) RequestKind.COMPLETE else RequestKind.PARTIAL
        val move = RequestKind.receipts.move(current.status, target, TransitionContext(caller, current, emptyMap()))
        val updated = writer.save(caller, current, move.to, data)
        if (lines && from != LineState.SENT) {
            val change =
                LineChangeFacts(caller.firmId, current.id, current.clientId!!, itemId, from, LineState.SENT, LineChangeReason.UPLOAD)
            ports.events.requestItemChanged(caller.eventActorId, change)
        }
        return updated
    }

    private fun itemOf(
        request: StoredRecord,
        itemId: UUID,
    ) = request.data.path(RequestKind.ITEMS).firstOrNull { it.path(RequestLineFields.ID).asText() == itemId.toString() }

    companion object {
        private const val REMIND = "remind"
        private const val UPLOAD = "upload"
        const val REMINDER_KEY = "work.request.reminder"
        private const val REQUEST_ID = "requestId"
        private const val CLIENT_ID = "clientId"
    }
}
