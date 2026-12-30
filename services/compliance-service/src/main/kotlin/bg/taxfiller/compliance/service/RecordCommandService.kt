package bg.taxfiller.compliance.service

import bg.taxfiller.compliance.mapper.RecordRowMapper
import bg.taxfiller.compliance.model.Caller
import bg.taxfiller.compliance.model.RecordChange
import bg.taxfiller.compliance.model.RecordDataShape
import bg.taxfiller.compliance.model.RecordKind
import bg.taxfiller.compliance.model.RecordView
import bg.taxfiller.compliance.model.StoredRecord
import bg.taxfiller.compliance.model.ValidationFailedException
import bg.taxfiller.compliance.repository.RecordReader
import bg.taxfiller.compliance.repository.RecordWriter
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

/** What every record change needs: storage, the firm transaction, the type rules, the views, the seal and the time. */
data class RecordCore(
    val store: RecordStore,
    val transactions: FirmTransactions,
    val rules: RecordRulesRegistry,
    val views: RecordViews,
    val clock: Clock,
) {
    val sealed: SealedFields get() = views.sealed
}

/**
 * Creates, changes and deletes compliance records the one way libs/records describes: in a firm transaction, with
 * `Idempotency-Key` on creates, `If-Match` and the lock on changes and deletes, the type's rules, and a history line
 * (field names only) in the same transaction. The type's sealed fields are checked with the rest of `data`, then
 * sealed apart and kept out of the `data` column; a change works on the opened record.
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
            idempotent(kind, caller, command.key, command.requestBody) { createIn(kind, caller, command.data).id }
        }

    /**
     * Runs [work] (which returns the id of the record it made or changed) once per `Idempotency-Key`, inside the
     * caller's firm transaction: a retry answers the record as it is now and changes nothing.
     */
    fun idempotent(
        kind: RecordKind,
        caller: Caller,
        key: UUID,
        requestBody: String,
        work: () -> UUID,
    ): RecordView {
        val previous = store.idempotency.previous(caller.firmId, key, requestBody)
        if (previous != null) return replay(kind, caller, previous)
        val id = work()
        store.idempotency.remember(caller.firmId, key, requestBody, StoredAnswer(CREATED, json.writeValueAsString(mapOf(ID to id))))
        return current(kind, caller, id)
    }

    /** Creates a record inside the caller's firm transaction. */
    fun createIn(
        kind: RecordKind,
        caller: Caller,
        data: ObjectNode,
    ): StoredRecord {
        val id = UUID.randomUUID()
        val typeRules = rules.of(kind.type)
        val draft = Draft(caller, id, null, shape.normalise(kind.type, data))
        val prepared = typeRules.prepare(draft)
        val now = clock.instant()
        val record =
            StoredRecord(
                id,
                caller.firmId,
                typeRules.clientIdOf(draft.copy(data = prepared)),
                1,
                kind.initialStatus,
                plain(kind, prepared),
                now,
                now,
            )
        store.writer.insert(kind.table, store.rows.toRow(record))
        if (kind.sealedFields.isNotEmpty()) sealed.seal(kind, caller.firmId, id, prepared)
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
        val kept = (patch as ObjectNode).deepCopy().apply { remove(target.kind.readOnlyFields) }
        return change(target) { opened -> MergePatch.apply(opened.data, kept) as ObjectNode }
    }

    /** Changes the record at the version read: [update] turns the opened record into its new `data`. */
    fun change(
        target: ChangeTarget,
        update: (StoredRecord) -> ObjectNode,
    ): RecordView =
        transactions.inFirm(target.caller.firmId) {
            val current = lockedForChange(target)
            views.view(target.kind, target.caller, changeIn(target.kind, target.caller, current, update))
        }

    /** As [change] for [current], already read for update and checked, inside the caller's firm transaction. */
    fun changeIn(
        kind: RecordKind,
        caller: Caller,
        current: StoredRecord,
        update: (StoredRecord) -> ObjectNode,
    ): StoredRecord {
        val typeRules = rules.of(kind.type)
        val opened = sealed.reveal(kind, listOf(current)).first()
        val prepared = typeRules.prepare(Draft(caller, current.id, opened, shape.normalise(kind.type, update(opened))))
        val plain = plain(kind, prepared)
        val sealedChanges = kind.sealedFields.filter { opened.data.get(it) != prepared.get(it) }
        val changes =
            (MergePatch.changedFields(current.data, plain) + sealedChanges)
                .filterNot { it in kind.indexFields }
                .distinct()
                .sorted()
        if (changes.isEmpty()) return current
        val now = clock.instant()
        val updated = current.copy(version = current.version + 1, data = plain, updatedAt = now)
        store.writer.update(kind.table, store.rows.toRow(updated))
        if (sealedChanges.isNotEmpty()) sealed.seal(kind, caller.firmId, current.id, prepared)
        store.activity.add(
            RecordRef(caller.firmId, kind.type, current.id),
            HistoryLine(now, caller.actorId, HistoryKind.EDITED, changes = changes),
        )
        typeRules.saved(RecordChange(caller, current, updated))
        return updated
    }

    /**
     * Deletes at the version read; 409 `delete_not_allowed` when the type keeps it (before the lock, so a submitted
     * file names why). The sealed fields are erased with it; the history stays.
     */
    fun delete(target: ChangeTarget) {
        transactions.inFirm(target.caller.firmId) {
            val kind = target.kind
            val current =
                store.reader.findForUpdate(kind.table, target.caller.firmId, target.id)?.let(store.rows::toModel)
                    ?: throw NotFoundException()
            IfMatch.require(target.ifMatch, current.version)
            val typeRules = rules.of(kind.type)
            typeRules.deleteBlocker(current)?.let { throw DeleteNotAllowedException(it) }
            store.writer.delete(kind.table, target.caller.firmId, target.id)
            if (kind.sealedFields.isNotEmpty()) sealed.erase(kind, target.caller.firmId, target.id)
            store.activity.add(
                RecordRef(target.caller.firmId, kind.type, target.id),
                HistoryLine(clock.instant(), target.caller.actorId, HistoryKind.DELETED),
            )
            typeRules.saved(RecordChange(target.caller, current, null))
        }
    }

    /** The record locked for this transaction, at the version the caller read and not locked against changes. */
    fun lockedForChange(target: ChangeTarget): StoredRecord = atVersion(target).also { views.requireUnlocked(target.kind, it) }

    /** As [lockedForChange] in any status: for what is not part of the review itself (how long a file is kept). */
    fun atVersion(target: ChangeTarget): StoredRecord {
        val kind = target.kind
        val current =
            store.reader.findForUpdate(kind.table, target.caller.firmId, target.id)?.let(store.rows::toModel) ?: throw NotFoundException()
        IfMatch.require(target.ifMatch, current.version)
        return current
    }

    /** The record a request with the same `Idempotency-Key` made or changed, as it is now. */
    private fun replay(
        kind: RecordKind,
        caller: Caller,
        previous: StoredAnswer,
    ): RecordView = current(kind, caller, UUID.fromString(json.readTree(previous.body).path(ID).asText()))

    private fun current(
        kind: RecordKind,
        caller: Caller,
        id: UUID,
    ): RecordView {
        val record = store.reader.find(kind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()
        return views.view(kind, caller, record)
    }

    /** [data] without the type's sealed fields: what the `data` column keeps. */
    private fun plain(
        kind: RecordKind,
        data: ObjectNode,
    ): ObjectNode = if (kind.sealedFields.isEmpty()) data else data.deepCopy().apply { remove(kind.sealedFields) }

    private companion object {
        const val CREATED = 201
        const val ID = "id"
        const val DATA = "data"
    }
}
