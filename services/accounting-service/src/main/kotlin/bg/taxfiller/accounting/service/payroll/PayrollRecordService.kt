package bg.taxfiller.accounting.service.payroll

import bg.taxfiller.accounting.mapper.Patched
import bg.taxfiller.accounting.mapper.TypedPatch
import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.ListQuery
import bg.taxfiller.accounting.model.PageView
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.Viewer
import bg.taxfiller.accounting.model.payroll.PayrollFilter
import bg.taxfiller.accounting.repository.payroll.PayrollRecordStore
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.IdempotentCreates
import bg.taxfiller.accounting.service.MoveCommand
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.accounting.service.SealedRecords
import bg.taxfiller.records.ActionKind
import bg.taxfiller.records.DeleteNotAllowedException
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordAction
import bg.taxfiller.records.RecordRef
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.JsonNode
import java.time.YearMonth
import java.util.UUID

/** Where one kind of payroll record is kept: its table, and what of it is sealed. */
data class PayrollRecords<T : Any>(
    val store: PayrollRecordStore,
    val sealed: SealedRecords<T>,
)

/**
 * The people, contracts, absences and civil payments of client employers, each through its [PayrollKind]. A change that
 * says something else of a month that was checked or closed is refused (409 `payroll_month_locked`): reopen it first.
 */
class PayrollRecordService<T : Any>(
    private val kind: PayrollKind<T>,
    private val records: PayrollRecords<T>,
    private val locks: RunLocks,
    private val support: RecordSupport,
    private val creates: IdempotentCreates,
    private val merge: TypedPatch<T>,
) {
    val statuses: Set<String> get() = kind.machine.statuses

    /** One page; with [open] the sealed fields are read too. */
    fun list(
        caller: Caller,
        query: ListQuery,
        filter: PayrollFilter,
        open: Boolean = true,
    ): PageView<T> =
        support.transactions.inFirm(caller.firmId) {
            val viewer = Viewer.of(caller)
            val page = records.store.list(viewer, query, filter)
            val items = if (open) records.sealed.open(caller.firmId, page.rows) else page.rows.map(records.sealed::plain)
            val counts = if (query.cursor == null) records.store.counts(viewer, query) else null
            PageView(items.map { view(caller, it) }, page.nextCursor, counts)
        }

    fun get(
        caller: Caller,
        id: UUID,
    ): RecordView<T> =
        support.transactions.inFirm(caller.firmId) {
            view(caller, records.store.find(caller.firmId, id)?.let(records.sealed::open) ?: throw NotFoundException())
        }

    fun history(
        caller: Caller,
        id: UUID,
        limit: Int,
        cursor: String?,
    ): HistoryPage = support.historyPage(RecordRef(caller.firmId, kind.type, id), limit, cursor)

    /** Makes a record; [entityId] is named only for what does not follow from another record (a person). */
    fun create(
        caller: Caller,
        request: CreateRequest,
        data: T,
        entityId: UUID? = null,
    ): RecordView<T> {
        val checked = kind.checked(data)
        val id = creates.once(caller, request) { insert(caller, checked, entityId) }
        return get(caller, id)
    }

    private fun insert(
        caller: Caller,
        data: T,
        entityId: UUID?,
    ): UUID {
        val home = kind.home(caller.firmId, data, entityId)
        support.requireOnClient(caller, AccountingPermissions.PAYROLL_WRITE, home.clientId)
        locks.require(caller.firmId, home.entityId) { kind.about(data, it) != null }
        kind.requireFits(Draft(caller.firmId, null, home.entityId, data))
        val now = support.now()
        val status = kind.machine.statuses.first()
        val record = Stored(UUID.randomUUID(), caller.firmId, home.clientId, home.entityId, 1, status, data, now, now)
        records.store.insert(records.sealed.seal(record))
        support.history(kind.type, record, support.created(caller))
        return record.id
    }

    fun edit(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
        patch: JsonNode,
    ): RecordView<T> = change(caller, id, ifMatch) { merge.apply(it, patch) }

    /** Stores what [edit] makes of the record at the version the caller read. */
    fun change(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
        edit: (T) -> Patched<T>,
    ): RecordView<T> =
        support.transactions.inFirm(caller.firmId) {
            val current = locked(caller, id, ifMatch)
            if (!editable(current)) throw ValidationFailedException("status", current.status)
            val patched = edit(current.data)
            val data = kind.checked(patched.value)
            if (data == current.data) return@inFirm view(caller, current)
            locks.require(caller.firmId, current.entityId) { differs(current.data, data, it) }
            kind.requireFits(Draft(caller.firmId, id, current.entityId, data))
            val updated = save(current.copy(data = data))
            support.history(kind.type, updated, support.edited(caller, patched.changes))
            view(caller, updated)
        }

    private fun differs(
        before: T,
        after: T,
        month: YearMonth,
    ) = kind.about(before, month) != kind.about(after, month)

    fun move(
        caller: Caller,
        id: UUID,
        command: MoveCommand,
    ): RecordView<T> =
        support.transactions.inFirm(caller.firmId) {
            val current = locked(caller, id, command.ifMatch)
            val move = support.allowed(kind.machine, current, command.to, Unit, caller)
            val updated = save(current.copy(status = move.to))
            support.history(kind.type, updated, support.moved(caller, current.status, move.to))
            view(caller, updated)
        }

    /** Removes a record entered by mistake; 409 `delete_not_allowed` once other records or a closed month need it. */
    fun delete(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ) = support.transactions.inFirm(caller.firmId) {
        val current = locked(caller, id, ifMatch)
        val touches = { month: YearMonth -> kind.about(current.data, month) != null }
        locks.require(caller.firmId, current.entityId, touches)
        if (kind.inUse(current)) throw DeleteNotAllowedException("in_use")
        kind.forget(current)
        records.store.delete(caller.firmId, id)
        records.sealed.forget(current)
        support.history(kind.type, current, HistoryLine(support.now(), caller.actorId, HistoryKind.DELETED))
    }

    private fun locked(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ): Stored<T> {
        val record = records.store.lock(caller.firmId, id)?.let(records.sealed::open) ?: throw NotFoundException()
        IfMatch.require(ifMatch, record.version)
        return record
    }

    private fun save(changed: Stored<T>): Stored<T> {
        val next = changed.copy(version = changed.version + 1, updatedAt = support.now())
        records.store.update(records.sealed.seal(next))
        return next
    }

    /** An archived person is restored first; every other record can be edited while its months are open. */
    private fun editable(record: Stored<T>) = record.status == kind.machine.statuses.first()

    private fun view(
        caller: Caller,
        record: Stored<T>,
    ): RecordView<T> {
        val open = editable(record) && caller.may(AccountingPermissions.PAYROLL_WRITE)
        val edits = listOf(RecordAction("edit", ActionKind.EDIT), RecordAction("delete", ActionKind.DELETE)).takeIf { open }.orEmpty()
        val moves = kind.machine.actions(record.status, Unit, caller::may)
        return RecordView(kind.type, record, kind.machine.status(record.status), edits + moves, null)
    }
}
