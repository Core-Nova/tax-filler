package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.event.ConversationEventRecorder
import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.TriageItemKind
import bg.taxfiller.conversation.repository.SnoozeSweepReader
import bg.taxfiller.records.AbsenceProjection
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordRef
import java.time.Instant
import java.util.UUID

/**
 * Wakes snoozed triage items whose time has come: back to `assigned` when the item has an assignee, else `new`, by
 * the system (announced as `conversation.triage.item_changed.v1`). An assignee who is away that day
 * gives way to their cover (AF05, libs/records `AbsenceCover`), and the item keeps who was away in `coveredFor`. The due
 * items are found across firms; each is then changed in a transaction bound to its own firm.
 */
class SnoozeSweepService(
    core: RecordCore,
    private val due: SnoozeSweepReader,
    private val events: ConversationEventRecorder,
    private val absences: AbsenceProjection,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val clock = core.clock

    /** One pass over at most [batchSize] items; returns how many woke. */
    fun runOnce(batchSize: Int): Int {
        val now = clock.instant()
        val items = transactions.withoutFirm { due.due(now, batchSize) }
        return items.count { (firmId, id) -> transactions.inFirm(firmId) { wake(firmId, id, now) } }
    }

    private fun wake(
        firmId: UUID,
        id: UUID,
        now: Instant,
    ): Boolean {
        val kind = TriageItemKind
        val item = store.reader.findForUpdate(kind.table, firmId, id)?.let(store.rows::toModel) ?: return false
        val until = item.data.path(kind.SNOOZED_UNTIL).asText("")
        if (item.status != kind.SNOOZED || until.isEmpty() || Instant.parse(until).isAfter(now)) return false
        val assignee = uuidIn(item.data, kind.ASSIGNEE_ID)?.toString()
        val to = if (assignee != null) kind.ASSIGNED else kind.NEW
        kind.system.move(item.status, to, Unit)
        val cover = assignee?.let { absences.coverFor(firmId, it, item.clientId, now) }
        val data = item.data.deepCopy().apply { remove(kind.SNOOZED_UNTIL) }
        if (cover != null) data.put(kind.ASSIGNEE_ID, cover).put(kind.COVERED_FOR, assignee)
        val woken = item.copy(version = item.version + 1, status = to, data = data, updatedAt = now)
        store.writer.update(kind.table, store.rows.toRow(woken))
        val line =
            HistoryLine(
                now,
                Caller.system(firmId).actorId,
                HistoryKind.TRANSITION,
                from = item.status,
                to = to,
                changes = MergePatch.changedFields(item.data, data),
            )
        store.activity.add(RecordRef(firmId, kind.type, id), line)
        events.triageItemChanged(null, factsOf(woken))
        return true
    }
}
