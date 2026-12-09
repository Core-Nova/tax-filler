package bg.taxfiller.compliance.service

import bg.taxfiller.compliance.model.Caller
import bg.taxfiller.compliance.model.RecordKind
import bg.taxfiller.compliance.model.RecordView
import bg.taxfiller.compliance.model.StoredRecord
import bg.taxfiller.compliance.model.TransitionContext
import bg.taxfiller.records.ActionKind
import bg.taxfiller.records.RecordAction
import bg.taxfiller.records.RecordLockedException

/**
 * Turns stored records into what a caller sees: the sealed personal fields opened into `data`, status with tone, the
 * lock and the actions this caller may take now (moves their firm roles hold, whose guards pass and that the type
 * offers now, plus `edit` and `delete` with the write permission while the record is not locked; `delete` only where
 * the type allows it). A locked record offers its moves only.
 */
class RecordViews(
    val sealed: SealedFields,
    private val rules: RecordRulesRegistry,
) {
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
        sealed.reveal(kind, records).map { record ->
            val lock = kind.ownLock(record)
            val actions =
                when {
                    lock == null -> actions(kind, caller, record)
                    kind.movesWhenLocked -> moves(kind, caller, record)
                    else -> emptyList()
                }
            RecordView(kind.type, record, kind.machine.status(record.status), actions, lock)
        }

    /** 409 `record_locked` when [record] no longer changes. */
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
        val typeRules = rules.of(kind.type)
        val edits =
            listOfNotNull(
                RecordAction(EDIT, ActionKind.EDIT),
                RecordAction(DELETE, ActionKind.DELETE).takeIf { typeRules.deleteBlocker(record) == null },
            )
        return moves + edits
    }

    private fun moves(
        kind: RecordKind,
        caller: Caller,
        record: StoredRecord,
    ): List<RecordAction> {
        val typeRules = rules.of(kind.type)
        return kind.machine
            .actions(record.status, TransitionContext(caller, record, emptyMap()), caller::may)
            .filter { typeRules.offers(record, it.key) }
    }

    private companion object {
        const val EDIT = "edit"
        const val DELETE = "delete"
    }
}
