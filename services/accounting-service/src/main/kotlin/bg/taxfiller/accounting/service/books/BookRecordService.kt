package bg.taxfiller.accounting.service.books

import bg.taxfiller.accounting.mapper.TypedPatch
import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.ListQuery
import bg.taxfiller.accounting.model.PageView
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.Viewer
import bg.taxfiller.accounting.model.books.BookHome
import bg.taxfiller.accounting.repository.books.BookRecordStore
import bg.taxfiller.accounting.repository.books.Condition
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.IdempotentCreates
import bg.taxfiller.accounting.service.MoveCommand
import bg.taxfiller.accounting.service.SealedRecords
import bg.taxfiller.records.ActionKind
import bg.taxfiller.records.DeleteNotAllowedException
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordAction
import bg.taxfiller.records.RecordRef
import bg.taxfiller.records.StateMachine
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.JsonNode
import java.util.UUID

/** What differs between the kinds of book records a person types; every call runs in the caller's transaction. */
interface BookKind<T : Any> {
    val type: String
    val machine: StateMachine<Unit>

    /** [data] as it is stored; 400 naming every field that does not fit. */
    fun checked(data: T): T

    /** The rules that need other records of the company, for a new record or one that changes [before]. */
    fun requireFits(
        home: BookHome,
        before: Stored<T>?,
        data: T,
    )

    /** What moving [record] as [command] asks writes in it; refuses a move other records do not allow. */
    fun moved(
        record: Stored<T>,
        command: MoveCommand,
    ): T = record.data

    /** Why [record] cannot be deleted, or null. */
    fun keptBy(record: Stored<T>): String?
}

/** Where one kind of book record is kept: its table, and what of it is sealed. */
data class BookRecords<T : Any>(
    val store: BookRecordStore,
    val rows: SealedRecords<T>,
)

/** The accounts and fixed assets of client companies, each through its [BookKind]: the record pattern, once for both. */
class BookRecordService<T : Any>(
    private val kind: BookKind<T>,
    private val records: BookRecords<T>,
    private val gate: BookGate,
    private val creates: IdempotentCreates,
    private val merge: TypedPatch<T>,
) {
    private val support = gate.support
    val statuses: Set<String> get() = kind.machine.statuses

    fun list(
        caller: Caller,
        query: ListQuery,
        conditions: List<Condition> = emptyList(),
    ): PageView<T> =
        support.transactions.inFirm(caller.firmId) {
            val viewer = Viewer.of(caller)
            val page = records.store.list(viewer, query, conditions)
            val counts = if (query.cursor == null) records.store.counts(viewer, query) else null
            PageView(records.rows.open(caller.firmId, page.rows).map { view(caller, it) }, page.nextCursor, counts)
        }

    fun get(
        caller: Caller,
        id: UUID,
    ): RecordView<T> = support.transactions.inFirm(caller.firmId) { view(caller, read(caller, id)) }

    /** The record or 404, in the caller's transaction. */
    fun read(
        caller: Caller,
        id: UUID,
    ): Stored<T> = records.store.find(caller.firmId, id)?.let(records.rows::open) ?: throw NotFoundException()

    fun history(
        caller: Caller,
        id: UUID,
        limit: Int,
        cursor: String?,
    ): HistoryPage = support.historyPage(RecordRef(caller.firmId, kind.type, id), limit, cursor)

    /** Makes a record of the company [entityId]. */
    fun create(
        caller: Caller,
        request: CreateRequest,
        entityId: UUID,
        data: T,
    ): RecordView<T> {
        val checked = kind.checked(data)
        val id =
            creates.once(caller, request) {
                val home = gate.enter(caller, entityId)
                kind.requireFits(home, null, checked)
                insert(caller, home, checked).id
            }
        return get(caller, id)
    }

    /** Stores [data], already checked, as a new record; in the caller's transaction. */
    fun insert(
        caller: Caller,
        home: BookHome,
        data: T,
    ): Stored<T> {
        val now = support.now()
        val status = kind.machine.statuses.first()
        val record = Stored(UUID.randomUUID(), home.firmId, home.clientId, home.entityId, 1, status, data, now, now)
        records.store.insert(records.rows.seal(record))
        support.history(kind.type, record, support.created(caller))
        return record
    }

    fun edit(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
        patch: JsonNode,
    ): RecordView<T> =
        support.transactions.inFirm(caller.firmId) {
            val current = locked(caller, id, ifMatch)
            if (!editable(current)) throw ValidationFailedException("status", current.status)
            val patched = merge.apply(current.data, patch)
            val data = kind.checked(patched.value)
            if (data == current.data) return@inFirm view(caller, current)
            kind.requireFits(BookHome(current.firmId, current.clientId, current.entityId), current, data)
            val updated = save(current.copy(data = data))
            support.history(kind.type, updated, support.edited(caller, patched.changes))
            view(caller, updated)
        }

    fun move(
        caller: Caller,
        id: UUID,
        command: MoveCommand,
    ): RecordView<T> =
        support.transactions.inFirm(caller.firmId) {
            val current = locked(caller, id, command.ifMatch)
            val move = support.allowed(kind.machine, current, command.to, Unit, caller)
            val updated = save(current.copy(status = move.to, data = kind.moved(current, command)))
            support.history(kind.type, updated, support.moved(caller, current.status, move.to))
            view(caller, updated)
        }

    /** Removes a record entered by mistake; 409 `delete_not_allowed` once the books need it. */
    fun delete(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ) = support.transactions.inFirm(caller.firmId) {
        val current = locked(caller, id, ifMatch)
        kind.keptBy(current)?.let { throw DeleteNotAllowedException(it) }
        records.store.delete(caller.firmId, id)
        records.rows.forget(current)
        support.history(kind.type, current, HistoryLine(support.now(), caller.actorId, HistoryKind.DELETED))
    }

    private fun locked(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ): Stored<T> {
        val found = records.store.find(caller.firmId, id) ?: throw NotFoundException()
        gate.locks.hold(found.firmId, found.entityId)
        val record = records.store.lock(caller.firmId, id)?.let(records.rows::open) ?: throw NotFoundException()
        IfMatch.require(ifMatch, record.version)
        return record
    }

    private fun save(changed: Stored<T>): Stored<T> {
        val next = changed.copy(version = changed.version + 1, updatedAt = support.now())
        records.store.update(records.rows.seal(next))
        return next
    }

    /** A closed account or a disposed asset is restored before it changes. */
    private fun editable(record: Stored<T>) = record.status == kind.machine.statuses.first()

    private fun view(
        caller: Caller,
        record: Stored<T>,
    ): RecordView<T> {
        val open = editable(record) && caller.may(AccountingPermissions.WRITE)
        val edits = listOf(RecordAction("edit", ActionKind.EDIT), RecordAction("delete", ActionKind.DELETE)).takeIf { open }.orEmpty()
        val moves = kind.machine.actions(record.status, Unit, caller::may)
        return RecordView(kind.type, record, kind.machine.status(record.status), edits + moves, null)
    }
}
