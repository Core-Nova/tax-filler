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
import bg.taxfiller.records.RecordLockedException
import java.time.Instant
import java.util.UUID

/**
 * Turns stored records into what a caller sees: derived fields, status with tone, the lock and the actions this caller
 * may take now. The records of a former client are locked with it (`client_former`), so nothing about a client that
 * has left changes until it is taken back. A record's own lock may still allow its moves (a former client's take back,
 * withdrawing a sent proposal). Call inside a firm transaction.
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
            val inherited = formerSince[record.clientId]?.let { RecordLock(LockReason.CLIENT_FORMER, it) }
            val own = kind.ownLock(record)
            RecordView(
                kind.type,
                record,
                kind.machine.status(record.status),
                actions(kind, caller, record, own, inherited),
                own ?: inherited,
            )
        }
    }

    /** The lock of one record (its own, or its former client's). */
    fun lockOf(
        kind: RecordKind,
        record: StoredRecord,
    ): RecordLock? = kind.ownLock(record) ?: inheritedLock(kind, record)

    /** 409 `record_locked` unless [record] may still move: no lock, or only an own lock that allows its moves. */
    fun requireMovable(
        kind: RecordKind,
        record: StoredRecord,
    ) {
        kind.ownLock(record)?.takeUnless { kind.movableWhileLocked(it) }?.let { throw RecordLockedException(it.reason) }
        inheritedLock(kind, record)?.let { throw RecordLockedException(it.reason) }
    }

    private fun inheritedLock(
        kind: RecordKind,
        record: StoredRecord,
    ): RecordLock? =
        formerClients(kind, record.firmId, setOf(record.clientId))[record.clientId]?.let {
            RecordLock(LockReason.CLIENT_FORMER, it)
        }

    private fun actions(
        kind: RecordKind,
        caller: Caller,
        record: StoredRecord,
        own: RecordLock?,
        inherited: RecordLock?,
    ): List<RecordAction> {
        val movable = inherited == null && (own == null || kind.movableWhileLocked(own))
        val moves =
            if (movable) kind.machine.actions(record.status, TransitionContext(caller, record, emptyMap()), caller::may) else emptyList()
        if (own != null || inherited != null) return moves
        val commands = rules.of(kind.type).commands(caller, record)
        if (!caller.may(kind.writePermission)) return moves + commands
        val delete = if (kind.deletable) listOf(RecordAction(DELETE, ActionKind.DELETE)) else emptyList()
        return moves + commands + RecordAction(EDIT, ActionKind.EDIT) + delete
    }

    /** Former client groups among [clientIds], with the time they became former (their last change). */
    private fun formerClients(
        kind: RecordKind,
        firmId: UUID,
        clientIds: Set<UUID>,
    ): Map<UUID, Instant> {
        if (kind.type == ClientGroupKind.type || !kind.clientScoped) return emptyMap()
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
