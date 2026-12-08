package bg.taxfiller.work.service

import bg.taxfiller.records.ActionKind
import bg.taxfiller.records.RecordAction
import bg.taxfiller.records.RecordLockedException
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.RecordKind
import bg.taxfiller.work.model.RecordView
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TransitionContext

/**
 * Turns stored records into what a caller sees: status with tone, the lock and the actions this caller may take now
 * (moves their firm roles hold and whose guards pass, plus `edit` and `delete` with the write permission where the
 * type has them). A locked record (a filed job) offers nothing, except the moves of a type that still moves while
 * locked (a submitted timesheet).
 */
class RecordViews {
    fun view(
        kind: RecordKind,
        caller: Caller,
        record: StoredRecord,
    ): RecordView = views(kind, caller, listOf(record)).first()

    fun views(
        kind: RecordKind,
        caller: Caller,
        records: List<StoredRecord>,
    ): List<RecordView> =
        records.map { record ->
            val lock = kind.ownLock(record)
            val actions =
                when {
                    lock == null -> actions(kind, caller, record)
                    kind.movesWhenLocked -> moves(kind, caller, record)
                    else -> emptyList()
                }
            RecordView(kind.type, record, kind.machine.status(record.status), actions, lock)
        }

    /** 409 `record_locked` when [record] no longer changes or moves. */
    fun requireUnlocked(
        kind: RecordKind,
        record: StoredRecord,
    ) {
        kind.ownLock(record)?.let { throw RecordLockedException(it.reason) }
    }

    private fun actions(
        kind: RecordKind,
        caller: Caller,
        record: StoredRecord,
    ): List<RecordAction> {
        val moves = moves(kind, caller, record)
        if (!caller.may(kind.writePermission)) return moves
        val edit = if (kind.editable) listOf(RecordAction(EDIT, ActionKind.EDIT)) else emptyList()
        val delete = if (kind.deletable) listOf(RecordAction(DELETE, ActionKind.DELETE)) else emptyList()
        return moves + edit + delete
    }

    private fun moves(
        kind: RecordKind,
        caller: Caller,
        record: StoredRecord,
    ): List<RecordAction> = kind.machine.actions(record.status, TransitionContext(caller, record, emptyMap()), caller::may)

    private companion object {
        const val EDIT = "edit"
        const val DELETE = "delete"
    }
}
