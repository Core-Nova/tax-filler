package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.MessageKind
import bg.taxfiller.conversation.model.RecordKind
import bg.taxfiller.conversation.model.RecordView
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.model.ThreadKind
import bg.taxfiller.conversation.model.TransitionContext
import bg.taxfiller.conversation.model.TriageItemKind
import bg.taxfiller.records.ActionKind
import bg.taxfiller.records.RecordAction
import bg.taxfiller.records.RecordLockedException

/**
 * Turns stored records into what a caller sees: the sealed personal fields opened into `data`, status with tone, the
 * lock and the actions this caller may take now (moves their firm roles hold and whose guards pass, as commands for
 * a type whose moves have their own routes, plus the type's commands and `edit` and `delete` with the write
 * permission, as the type has them). A locked record offers nothing, or its moves only when the type moves while locked.
 */
class RecordViews(
    val sealed: SealedFields,
    private val sla: InboxSla? = null,
    private val states: ThreadStates? = null,
    private val about: MessageAbout? = null,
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
        decorated(kind, caller, sealed.reveal(kind, records)).map { record ->
            val lock = kind.ownLock(record)
            val actions =
                when {
                    lock == null -> actions(kind, caller, record)
                    kind.movesWhenLocked -> moves(kind, caller, record)
                    else -> emptyList()
                }
            RecordView(kind.type, record, kind.machine.status(record.status), actions.filter { allowed(kind, caller, it) }, lock)
        }

    /** The triage items with their first-reply time and overdue flag (AF37) and the threads with their states (AF13), for the response only. */
    private fun decorated(
        kind: RecordKind,
        caller: Caller,
        records: List<StoredRecord>,
    ): List<StoredRecord> =
        when {
            kind.type == TriageItemKind.type && sla != null -> sla.decorate(caller, records)
            kind.type == ThreadKind.type && states != null -> states.decorate(caller, records)
            kind.type == MessageKind.type && about != null -> withoutAboutWhenOff(caller, records, about)
            else -> records
        }

    /** `about` of a message (AF58) is returned only while `portal.return_documents` is on for the firm. */
    private fun withoutAboutWhenOff(
        caller: Caller,
        records: List<StoredRecord>,
        about: MessageAbout,
    ): List<StoredRecord> {
        if (about.enabled(caller.firmId)) return records
        return records.map { record ->
            if (!record.data.has(MessageKind.ABOUT)) {
                record
            } else {
                record.copy(data = record.data.deepCopy().also { it.remove(MessageKind.ABOUT) })
            }
        }
    }

    /** The move `wait` exists only while the firm's inbox tools are on (AF37). */
    private fun allowed(
        kind: RecordKind,
        caller: Caller,
        action: RecordAction,
    ): Boolean = kind.type != TriageItemKind.type || action.key != TriageItemKind.WAIT || sla?.enabled(caller.firmId) == true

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
        val edits =
            listOfNotNull(
                RecordAction(EDIT, ActionKind.EDIT).takeIf { kind.editable },
                RecordAction(DELETE, ActionKind.DELETE).takeIf { kind.deletable },
            )
        return moves + kind.commands(record) + edits
    }

    private fun moves(
        kind: RecordKind,
        caller: Caller,
        record: StoredRecord,
    ): List<RecordAction> =
        kind.machine
            .actions(record.status, TransitionContext(caller, record, emptyMap()), caller::may)
            .map { if (kind.movesAreCommands) it.copy(kind = ActionKind.COMMAND) else it }

    private companion object {
        const val EDIT = "edit"
        const val DELETE = "delete"
    }
}
