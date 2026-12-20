package bg.taxfiller.work.service

import bg.taxfiller.messaging.DocumentEvents
import bg.taxfiller.messaging.DocumentReceived
import bg.taxfiller.messaging.RecipientAudience
import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordRef
import bg.taxfiller.records.TransitionNotAllowedException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.event.NotifyCommand
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.RecordChange
import bg.taxfiller.work.model.RecordView
import bg.taxfiller.work.model.RequestKind
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TransitionContext
import bg.taxfiller.work.repository.ConsumedEvents
import bg.taxfiller.work.repository.PortalDirectory
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.LocalDate
import java.util.UUID

/**
 * The two commands of a document request besides the record pattern: an item arrived (`/items/{itemId}/received`,
 * with `If-Match`) and a reminder to the client (`/remind`). Items arrive only while the request is open (sent,
 * viewed or partial; otherwise 409 `transition_not_allowed`): the first makes it `partial`, the last `complete`. A
 * reminder counts in `data.reminders` and asks notification-service (`notify.requested`, event key
 * `work.request.reminder`) to tell the client group's portal contacts who may upload. Both write a history line.
 */
class RequestItemService(
    core: RecordCore,
    private val portal: PortalDirectory,
    private val events: WorkEventRecorder,
    private val consumed: ConsumedEvents,
    private val flags: FeatureFlags,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val rules = core.rules
    private val views = core.views
    private val clock = core.clock

    fun received(
        caller: Caller,
        id: UUID,
        itemId: UUID,
        ifMatch: String?,
        documentId: UUID?,
    ): RecordView =
        transactions.inFirm(caller.firmId) {
            val current = locked(caller, id)
            IfMatch.require(ifMatch, current.version)
            val item = current.data.path(RequestKind.ITEMS).firstOrNull { it.path(RequestRules.ID).asText() == itemId.toString() }
            if (item == null) throw NotFoundException()
            if (current.status !in RequestKind.OPEN) throw TransitionNotAllowedException(current.status, RequestKind.COMPLETE)
            val already = item.path(RequestRules.RECEIVED).asBoolean(false)
            val sameDocument = documentId == null || item.path(RequestRules.DOCUMENT_ID).asText("") == documentId.toString()
            if (already && sameDocument) return@inFirm views.view(RequestKind, caller, current)
            views.view(RequestKind, caller, receive(caller, current, itemId, documentId))
        }

    /**
     * `document.received`: a firm file arrived for request item [DocumentReceived.requestItemId]. The item is marked
     * received with the file's id, as the system, only when the item belongs to an open request of the same firm and
     * client group, and is not received yet. Anything else (another client, no such item, a closed request, an item
     * already in, a redelivery) changes nothing; a request is never moved for an event it does not match. Handled once
     * per firm (`consumed_event`); nothing for a firm with `firm.work` off.
     */
    fun documentReceived(event: DocumentReceived) {
        val clientId = event.clientId
        if (clientId == null || !flags.enabled(FeatureFlags.WORK, event.firmId.toString(), emptySet())) return
        transactions.inFirm(event.firmId) {
            if (consumed.firstTime(event.firmId, event.eventId, DocumentEvents.RECEIVED, clock.instant())) {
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
        val current = locked(Caller.system(event.firmId), row.id)
        val item = current.data.path(RequestKind.ITEMS).firstOrNull { it.path(RequestRules.ID).asText() == event.requestItemId.toString() }
        if (item == null || item.path(RequestRules.RECEIVED).asBoolean(false) || current.status !in RequestKind.OPEN) return
        receive(Caller.system(event.firmId), current, event.requestItemId, event.documentId)
    }

    /**
     * Reminds the client group. By hand it counts in `reminders`; [scheduled] (the sweep, AF09) counts in
     * `autoReminders` instead, so the cadence is not moved by someone's nudge. Both note the day in `lastReminderOn`.
     */
    fun remind(
        caller: Caller,
        id: UUID,
        scheduled: Boolean = false,
    ) {
        transactions.inFirm(caller.firmId) {
            val current = locked(caller, id)
            if (current.status !in RequestKind.OPEN) throw TransitionNotAllowedException(current.status, REMIND)
            val counter = if (scheduled) RequestKind.AUTO_REMINDERS else RequestKind.REMINDERS
            val data = current.data.deepCopy().put(counter, current.data.path(counter).asInt(0) + 1)
            data.put(RequestKind.LAST_REMINDER_ON, LocalDate.ofInstant(clock.instant(), AbsenceCover.FIRM_ZONE).toString())
            save(caller, current, current.status, data)
            val clientId = current.clientId!!
            val recipients = portal.contacts(caller.firmId, clientId, UPLOAD)
            val refs = mapOf(REQUEST_ID to current.id.toString(), CLIENT_ID to clientId.toString())
            events.notifyRequested(
                caller.eventActorId,
                NotifyCommand(caller.firmId, REMINDER_KEY, recipients, refs, RecipientAudience.CONTACT),
            )
        }
    }

    private fun receive(
        caller: Caller,
        current: StoredRecord,
        itemId: UUID,
        documentId: UUID?,
    ): StoredRecord {
        val data = current.data.deepCopy()
        val items = data.path(RequestKind.ITEMS)
        items.filterIsInstance<ObjectNode>().filter { it.path(RequestRules.ID).asText() == itemId.toString() }.forEach { item ->
            item.put(RequestRules.RECEIVED, true)
            documentId?.let { item.put(RequestRules.DOCUMENT_ID, it.toString()) }
        }
        val allIn = items.filter { it.path(RequestRules.REQUIRED).asBoolean(true) }.all { it.path(RequestRules.RECEIVED).asBoolean(false) }
        val target = if (allIn) RequestKind.COMPLETE else RequestKind.PARTIAL
        val move = RequestKind.receipts.move(current.status, target, context(caller, current))
        return save(caller, current, move.to, data)
    }

    private fun context(
        caller: Caller,
        current: StoredRecord,
    ) = TransitionContext(caller, current, emptyMap())

    /** Stores the new version, writes the history line (a move when the status changed) and runs the type's rules. */
    private fun save(
        caller: Caller,
        current: StoredRecord,
        status: String,
        data: ObjectNode,
    ): StoredRecord {
        val now = clock.instant()
        val updated = current.copy(version = current.version + 1, status = status, data = data, updatedAt = now)
        store.writer.update(RequestKind.table, store.rows.toRow(updated))
        val changed = MergePatch.changedFields(current.data, data)
        val line =
            if (status != current.status) {
                HistoryLine(now, caller.actorId, HistoryKind.TRANSITION, from = current.status, to = status)
            } else {
                HistoryLine(now, caller.actorId, HistoryKind.EDITED, changes = changed)
            }
        store.activity.add(RecordRef(caller.firmId, RequestKind.type, current.id), line)
        rules.of(RequestKind.type).saved(RecordChange(caller, current, updated))
        return updated
    }

    private fun locked(
        caller: Caller,
        id: UUID,
    ): StoredRecord =
        store.reader.findForUpdate(RequestKind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()

    private companion object {
        const val REMIND = "remind"
        const val UPLOAD = "upload"
        const val REMINDER_KEY = "work.request.reminder"
        const val REQUEST_ID = "requestId"
        const val CLIENT_ID = "clientId"
    }
}
