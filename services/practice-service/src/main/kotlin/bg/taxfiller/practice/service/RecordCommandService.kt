package bg.taxfiller.practice.service

import bg.taxfiller.practice.mapper.RecordRowMapper
import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.RecordChange
import bg.taxfiller.practice.model.RecordDataShape
import bg.taxfiller.practice.model.RecordKind
import bg.taxfiller.practice.model.RecordView
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.RecordReader
import bg.taxfiller.practice.repository.RecordWriter
import bg.taxfiller.records.ActivityLog
import bg.taxfiller.records.DeleteNotAllowedException
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.IdempotencyStore
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordRef
import bg.taxfiller.records.StoredAnswer
import bg.taxfiller.records.requireUnlocked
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
 * Creates, edits and deletes practice records the one way libs/records describes: in a firm transaction, with
 * `Idempotency-Key` on creates, `If-Match` and the lock on edits and deletes, the type's rules, and a history line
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
                store.idempotency.remember(
                    caller.firmId,
                    command.key,
                    command.requestBody,
                    StoredAnswer(
                        CREATED,
                        json.writeValueAsString(
                            mapOf(
                                ID to record.id,
                            ),
                        ),
                    ),
                )
                views.view(kind, caller, record)
            }
        }

    /** Creates a record inside the caller's firm transaction (no idempotency key): bulk assignment uses it too. */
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

    /** JSON Merge Patch of `data` at the version read (`If-Match`). An edit that changes nothing keeps the version. */
    fun edit(
        kind: RecordKind,
        caller: Caller,
        id: UUID,
        ifMatch: String?,
        patch: JsonNode,
    ): RecordView =
        transactions.inFirm(caller.firmId) {
            val current = lockedForChange(kind, caller, id, ifMatch)
            views.view(kind, caller, editIn(kind, caller, current, patch))
        }

    /** Applies [patch] to [current] inside the caller's firm transaction, after the version and lock checks. */
    fun editIn(
        kind: RecordKind,
        caller: Caller,
        current: StoredRecord,
        patch: JsonNode,
    ): StoredRecord {
        if (!patch.isObject) throw ValidationFailedException(DATA, "not_an_object")
        val typeRules = rules.of(kind.type)
        val merged = MergePatch.apply(current.data, withoutReadOnly(kind, patch as ObjectNode))
        val prepared = typeRules.prepare(Draft(caller, current.id, current, shape.normalise(kind.type, merged)))
        val changes = MergePatch.changedFields(current.data, prepared)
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

    /** Deletes at the version read; 409 `delete_not_allowed` when other records depend on it. The history stays. */
    fun delete(
        kind: RecordKind,
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ) {
        transactions.inFirm(caller.firmId) {
            val current = lockedForChange(kind, caller, id, ifMatch)
            val typeRules = rules.of(kind.type)
            typeRules.deleteBlocker(current)?.let { throw DeleteNotAllowedException(it) }
            store.writer.delete(kind.table, caller.firmId, id)
            store.activity.add(RecordRef(caller.firmId, kind.type, id), HistoryLine(clock.instant(), caller.actorId, HistoryKind.DELETED))
            typeRules.saved(RecordChange(caller, current, null))
        }
    }

    /** The record locked for this transaction, at the version the caller read and not locked against changes. */
    private fun lockedForChange(
        kind: RecordKind,
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ): StoredRecord {
        val current = store.reader.findForUpdate(kind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()
        IfMatch.require(ifMatch, current.version)
        requireUnlocked(views.lockOf(kind, current))
        return current
    }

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
