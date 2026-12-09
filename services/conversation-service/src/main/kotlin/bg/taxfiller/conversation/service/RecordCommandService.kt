package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.mapper.RecordRowMapper
import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.RecordChange
import bg.taxfiller.conversation.model.RecordDataShape
import bg.taxfiller.conversation.model.RecordKind
import bg.taxfiller.conversation.model.RecordView
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.model.ValidationFailedException
import bg.taxfiller.conversation.repository.RecordReader
import bg.taxfiller.conversation.repository.RecordWriter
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

/** The storage a record change touches (rows, history, idempotency keys), wired in config. */
data class RecordStore(
    val reader: RecordReader,
    val writer: RecordWriter,
    val rows: RecordRowMapper,
    val activity: ActivityLog,
    val idempotency: IdempotencyStore,
)

/** What every record change needs: storage, the firm transaction, the type rules, the views, the seal and the time. */
data class RecordCore(
    val store: RecordStore,
    val transactions: FirmTransactions,
    val rules: RecordRulesRegistry,
    val views: RecordViews,
    val sealed: SealedFields,
    val clock: Clock,
)

/**
 * Creates, edits and deletes conversation records the one way libs/records describes: in a firm transaction, with
 * `Idempotency-Key` on creates, `If-Match` and the lock on edits and deletes, the type's rules, and a history line
 * (field names only) in the same transaction. The type's sealed fields are checked with the rest of `data`, then
 * sealed apart and kept out of the `data` column; an edit merges into the opened record.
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
    private val sealed = core.sealed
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

    /** Creates a record inside the caller's firm transaction (no idempotency key): the mailbox create wraps it. */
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
        val plain = withoutSealed(kind, prepared)
        val record =
            StoredRecord(id, caller.firmId, typeRules.clientIdOf(draft.copy(data = prepared)), 1, kind.initialStatus, plain, now, now)
        store.writer.insert(kind.table, store.rows.toRow(record))
        if (kind.sealedFields.isNotEmpty()) sealed.seal(kind, caller.firmId, id, sealedValues(kind, prepared))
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
        val opened = if (kind.sealedFields.isEmpty()) current else sealed.reveal(kind, listOf(current)).first()
        val merged = MergePatch.apply(opened.data, withoutReadOnly(kind, patch as ObjectNode))
        val prepared = typeRules.prepare(Draft(caller, current.id, opened, shape.normalise(kind.type, merged)))
        val plain = withoutSealed(kind, prepared)
        val sealedChanges = kind.sealedFields.filter { opened.data.get(it) != prepared.get(it) }
        val changes =
            (
                MergePatch.changedFields(
                    current.data,
                    plain,
                ) + sealedChanges
            ).filterNot { it in kind.indexFields }.distinct().sorted()
        if (changes.isEmpty()) return current
        val now = clock.instant()
        val updated = current.copy(version = current.version + 1, data = plain, updatedAt = now)
        store.writer.update(kind.table, store.rows.toRow(updated))
        if (sealedChanges.isNotEmpty()) sealed.seal(kind, caller.firmId, current.id, sealedValues(kind, prepared))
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
        views.requireUnlocked(kind, current)
        return current
    }

    /** The record a create with the same `Idempotency-Key` made, inside the caller's firm transaction. */
    fun replay(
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

    /** [data] without the type's sealed fields: what the `data` column keeps. */
    private fun withoutSealed(
        kind: RecordKind,
        data: ObjectNode,
    ): ObjectNode = if (kind.sealedFields.isEmpty()) data else data.deepCopy().apply { remove(kind.sealedFields) }

    /** The type's sealed fields of [data] as plain values (texts), for the seal. */
    private fun sealedValues(
        kind: RecordKind,
        data: ObjectNode,
    ): Map<String, Any?> =
        kind.sealedFields.associateWith { field ->
            data.get(field)?.takeUnless { it.isNull }?.let { json.treeToValue(it, Any::class.java) }
        }

    private companion object {
        const val CREATED = 201
        const val ID = "id"
        const val DATA = "data"
    }
}
