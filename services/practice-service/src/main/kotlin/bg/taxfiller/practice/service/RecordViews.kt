package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.ClientGroupKind
import bg.taxfiller.practice.model.RecordKind
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.RecordView
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.TransitionContext
import bg.taxfiller.practice.repository.RecordReader
import bg.taxfiller.records.ActionKind
import bg.taxfiller.records.LockReason
import bg.taxfiller.records.RecordAction
import bg.taxfiller.records.RecordLock
import java.util.UUID

/**
 * Turns stored records into what a caller sees: derived fields, status with tone, the lock and the actions this caller
 * may take now. The records of a former client are locked with it (`client_former`), so nothing about a client that
 * has left changes until it is taken back. Call inside a firm transaction.
 */
class RecordViews(
    private val reader: RecordReader,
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
    ): List<RecordView> {
        if (records.isEmpty()) return emptyList()
        val formerSince = formerClients(kind, caller.firmId, records.map { it.clientId }.toSet())
        return rules.of(kind.type).decorate(caller.firmId, records).map { record ->
            val lock = kind.ownLock(record) ?: formerSince[record.clientId]?.let { RecordLock(LockReason.CLIENT_FORMER, it) }
            RecordView(kind.type, record, kind.machine.status(record.status), actions(kind, caller, record, lock), lock)
        }
    }

    /** The lock of one record (its own, or its former client's). */
    fun lockOf(
        kind: RecordKind,
        record: StoredRecord,
    ): RecordLock? =
        kind.ownLock(record)
            ?: formerClients(kind, record.firmId, setOf(record.clientId))[record.clientId]?.let { RecordLock(LockReason.CLIENT_FORMER, it) }

    private fun actions(
        kind: RecordKind,
        caller: Caller,
        record: StoredRecord,
        lock: RecordLock?,
    ): List<RecordAction> {
        val movable = lock == null || kind.ownLock(record) != null
        val moves =
            if (movable) kind.machine.actions(record.status, TransitionContext(caller, record, emptyMap()), caller::may) else emptyList()
        if (lock != null || !caller.may(kind.writePermission)) return moves
        val delete = if (kind.deletable) listOf(RecordAction(DELETE, ActionKind.DELETE)) else emptyList()
        return moves + RecordAction(EDIT, ActionKind.EDIT) + delete
    }

    /** Former client groups among [clientIds], with the time they became former (their last change). */
    private fun formerClients(
        kind: RecordKind,
        firmId: UUID,
        clientIds: Set<UUID>,
    ): Map<UUID, java.time.Instant> {
        if (kind.type == ClientGroupKind.type) return emptyMap()
        return reader
            .byClients(RecordTables.CLIENT_GROUP, firmId, clientIds)
            .filter { it.status == ClientGroupKind.FORMER }
            .associate { it.id to it.updatedAt }
    }

    private companion object {
        const val EDIT = "edit"
        const val DELETE = "delete"
    }
}
