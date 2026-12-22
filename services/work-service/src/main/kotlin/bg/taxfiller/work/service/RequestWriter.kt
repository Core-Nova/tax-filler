package bg.taxfiller.work.service

import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordRef
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.RecordChange
import bg.taxfiller.work.model.RequestKind
import bg.taxfiller.work.model.StoredRecord
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/**
 * Writes a document request outside the record pattern's edit (an item in, a reminder, a line's state, the return's
 * sync): the new version, one history line (a move when the status changed, else the names of the changed fields) and
 * the type's rules (`work.request.sent.v1` / `.completed.v1`, the job's count and wait). Call inside a firm transaction.
 */
class RequestWriter(
    core: RecordCore,
) {
    private val store = core.store
    private val rules = core.rules
    private val clock = core.clock

    /** The request [id] of the caller's firm, locked for the change; 404 when there is none. */
    fun locked(
        caller: Caller,
        id: UUID,
    ): StoredRecord =
        store.reader.findForUpdate(RequestKind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()

    fun save(
        caller: Caller,
        current: StoredRecord,
        status: String,
        data: ObjectNode,
    ): StoredRecord {
        val now = clock.instant()
        val updated = current.copy(version = current.version + 1, status = status, data = data, updatedAt = now)
        store.writer.update(RequestKind.table, store.rows.toRow(updated))
        val line =
            if (status != current.status) {
                HistoryLine(now, caller.actorId, HistoryKind.TRANSITION, from = current.status, to = status)
            } else {
                HistoryLine(now, caller.actorId, HistoryKind.EDITED, changes = MergePatch.changedFields(current.data, data))
            }
        store.activity.add(RecordRef(caller.firmId, RequestKind.type, current.id), line)
        rules.of(RequestKind.type).saved(RecordChange(caller, current, updated))
        return updated
    }
}
