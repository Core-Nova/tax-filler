package bg.taxfiller.billing.service

import bg.taxfiller.billing.mapper.RecordRowMapper
import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.RecordChange
import bg.taxfiller.billing.model.RecordDataShape
import bg.taxfiller.billing.model.RecordKind
import bg.taxfiller.billing.model.RecordView
import bg.taxfiller.billing.model.StoredRecord
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.billing.repository.RecordReader
import bg.taxfiller.billing.repository.RecordWriter
import bg.taxfiller.records.ActivityLog
import bg.taxfiller.records.DeleteNotAllowedException
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.IdempotencyStore
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordRef
import bg.taxfiller.records.StoredAnswer
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Clock
import java.util.UUID

/** A create with its `Idempotency-Key` and the request body as sent (for the key's hash). */
data class CreateCommand(
    val key: UUID,
    val requestBody: String,
    val data: ObjectNode,
)

/** A change of one record at the version the caller read (`If-Match`). */
data class ChangeTarget(
    val kind: RecordKind,
    val caller: Caller,
    val id: UUID,
    val ifMatch: String?,
)

/** The storage a record change touches (rows, history, idempotency keys), wired in config. */
data class RecordStore(
    val reader: RecordReader,
    val writer: RecordWriter,
    val rows: RecordRowMapper,
    val activity: ActivityLog,
    val idempotency: IdempotencyStore,
)

/** What every record change needs: storage, the firm transaction, the type rules, the views and the time. */
data class RecordCore(
    val store: RecordStore,
    val transactions: FirmTransactions,
    val rules: RecordRulesRegistry,
    val views: RecordViews,
    val clock: Clock,
)

/**
 * Creates, changes and deletes billing records the one way libs/records describes: in a firm transaction, with
 * `Idempotency-Key` on creates, `If-Match` and the lock on changes and deletes, the type's rules, and a history line
 * (field names only) in the same transaction.
 */
class RecordCommandService(
    core: RecordCore,
    private val shape: RecordDataShape,
    private val json: ObjectMapper,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val rules = core.rules
    private val views = core.views
    private val clock = core.clock

    /** Creates the record, or answers a retry with the record the first request made. */
    fun create(
        kind: RecordKind,
        caller: Caller,
        command: CreateCommand,
    ): RecordView =
        transactions.inFirm(caller.firmId) {
            val previous = store.idempotency.previous(caller.firmId, command.key, command.requestBody)
            if (previous != null) {
                replay(kind, caller, previous)
            } else {
                val record = createIn(kind, caller, command.data)
                val answer = StoredAnswer(CREATED, json.writeValueAsString(mapOf(ID to record.id)))
                store.idempotency.remember(caller.firmId, command.key, command.requestBody, answer)
                views.view(kind, caller, record)
            }
        }

    /** Creates a record inside the caller's firm transaction (the fields the server keeps are dropped first). */
    fun createIn(
        kind: RecordKind,
        caller: Caller,
        data: ObjectNode,
    ): StoredRecord {
        val id = UUID.randomUUID()
        val typeRules = rules.of(kind.type)
        val draft = Draft(caller, id, null, shape.normalise(kind.type, withoutReadOnly(kind, data)))
        val prepared = typeRules.prepare(draft)
        val now = clock.instant()
        val record =
            StoredRecord(id, caller.firmId, typeRules.clientIdOf(draft.copy(data = prepared)), 1, kind.initialStatus, prepared, now, now)
        store.writer.insert(kind.table, store.rows.toRow(record))
        store.activity.add(RecordRef(caller.firmId, kind.type, id), HistoryLine(now, caller.actorId, HistoryKind.CREATED))
        typeRules.saved(RecordChange(caller, null, record))
        return record
    }

    /** JSON Merge Patch of `data` (read-only fields left out) at the version read. A patch that changes nothing keeps the version. */
    fun edit(
        target: ChangeTarget,
        patch: JsonNode,
    ): RecordView {
        if (!patch.isObject) throw ValidationFailedException(DATA, "not_an_object")
        val kept = withoutReadOnly(target.kind, patch as ObjectNode)
        return transactions.inFirm(target.caller.firmId) {
            val current = lockedForChange(target)
            val updated = changeIn(target.kind, target.caller, current) { MergePatch.apply(it.data, kept) as ObjectNode }
            views.view(target.kind, target.caller, updated)
        }
    }

    /** Changes [current] (read for update and checked, in the caller's firm transaction): [update] gives its new `data`. */
    fun changeIn(
        kind: RecordKind,
        caller: Caller,
        current: StoredRecord,
        update: (StoredRecord) -> ObjectNode,
    ): StoredRecord {
        val typeRules = rules.of(kind.type)
        val prepared = typeRules.prepare(Draft(caller, current.id, current, shape.normalise(kind.type, update(current))))
        val changes = MergePatch.changedFields(current.data, prepared).sorted()
        if (changes.isEmpty()) return current
        val now = clock.instant()
        val updated = current.copy(version = current.version + 1, data = prepared, updatedAt = now)
        store.writer.update(kind.table, store.rows.toRow(updated))
        store.activity.add(
            RecordRef(caller.firmId, kind.type, current.id),
            HistoryLine(now, caller.actorId, HistoryKind.EDITED, changes = changes),
        )
        typeRules.saved(RecordChange(caller, current, updated))
        return updated
    }

    /** Deletes at the version read; 409 `delete_not_allowed` when the type keeps it (before the lock, so it names why). */
    fun delete(target: ChangeTarget) {
        transactions.inFirm(target.caller.firmId) {
            val kind = target.kind
            val current =
                store.reader.findForUpdate(kind.table, target.caller.firmId, target.id)?.let(store.rows::toModel)
                    ?: throw NotFoundException()
            IfMatch.require(target.ifMatch, current.version)
            val typeRules = rules.of(kind.type)
            typeRules.deleteBlocker(current)?.let { throw DeleteNotAllowedException(it) }
            views.requireUnlocked(kind, current)
            store.writer.delete(kind.table, target.caller.firmId, target.id)
            store.activity.add(
                RecordRef(target.caller.firmId, kind.type, target.id),
                HistoryLine(clock.instant(), target.caller.actorId, HistoryKind.DELETED),
            )
            typeRules.saved(RecordChange(target.caller, current, null))
        }
    }

    /** The record locked for this transaction, at the version the caller read and not locked against changes. */
    private fun lockedForChange(target: ChangeTarget): StoredRecord {
        val kind = target.kind
        val current =
            store.reader.findForUpdate(kind.table, target.caller.firmId, target.id)?.let(store.rows::toModel) ?: throw NotFoundException()
        IfMatch.require(target.ifMatch, current.version)
        views.requireUnlocked(kind, current)
        return current
    }

    /** The record a request with the same `Idempotency-Key` made, as it is now. */
    private fun replay(
        kind: RecordKind,
        caller: Caller,
        previous: StoredAnswer,
    ): RecordView {
        val id = UUID.fromString(json.readTree(previous.body).path(ID).asText())
        val record = store.reader.find(kind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()
        return views.view(kind, caller, record)
    }

    private fun withoutReadOnly(
        kind: RecordKind,
        data: ObjectNode,
    ): ObjectNode = data.deepCopy().apply { remove(kind.readOnlyFields) }

    private companion object {
        const val CREATED = 201
        const val ID = "id"
        const val DATA = "data"
    }
}
