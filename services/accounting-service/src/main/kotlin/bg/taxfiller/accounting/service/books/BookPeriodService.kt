package bg.taxfiller.accounting.service.books

import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.model.AccountingMetrics
import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.LaterPeriodClosedException
import bg.taxfiller.accounting.model.ListQuery
import bg.taxfiller.accounting.model.PageView
import bg.taxfiller.accounting.model.PeriodIncompleteException
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.Viewer
import bg.taxfiller.accounting.model.books.BookHome
import bg.taxfiller.accounting.model.books.BookPeriod
import bg.taxfiller.accounting.model.books.BookPeriodKind
import bg.taxfiller.accounting.model.books.BookPeriodView
import bg.taxfiller.accounting.model.books.BookSnapshot
import bg.taxfiller.accounting.model.books.TrialBalance
import bg.taxfiller.accounting.model.books.bookLockOf
import bg.taxfiller.accounting.model.month.MonthStatus
import bg.taxfiller.accounting.model.month.Step
import bg.taxfiller.accounting.repository.MonthStore
import bg.taxfiller.accounting.repository.books.BookSnapshotStore
import bg.taxfiller.accounting.repository.books.BookSpan
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.IdempotentCreates
import bg.taxfiller.accounting.service.MoveCommand
import bg.taxfiller.accounting.service.SettingService
import bg.taxfiller.accounting.service.month.MonthMoves
import bg.taxfiller.accounting.service.month.sha256
import bg.taxfiller.records.ActionKind
import bg.taxfiller.records.DeleteNotAllowedException
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordAction
import bg.taxfiller.records.RecordRef
import bg.taxfiller.records.requireUnlocked
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.YearMonth
import java.util.UUID

/** Where the periods of one kind are kept, and what they were closed with. */
data class BookPeriodTables(
    val periods: MonthStore,
    val rows: RecordRowMapper<BookPeriod>,
    val snapshots: BookSnapshotStore,
    val json: ObjectMapper,
)

/** What a period is checked and closed on. */
data class BookFigures(
    val checks: BookChecks,
    val reads: BookReadService,
    val settings: SettingService,
    val metrics: AccountingMetrics,
)

/**
 * The months, or the years, of the books: opened, checked against the list of what is missing, approved by a second person
 * and closed with a snapshot of the trial balance. Nothing dated in or before a period that is not open is written.
 */
class BookPeriodService(
    private val kind: BookPeriodKind,
    private val tables: BookPeriodTables,
    private val figures: BookFigures,
    private val gate: BookGate,
    private val creates: IdempotentCreates,
) {
    private val support = gate.support
    private val machine = kind.machine
    val statuses: Set<String> get() = machine.statuses

    fun list(
        caller: Caller,
        query: ListQuery,
    ): PageView<BookPeriod> =
        support.transactions.inFirm(caller.firmId) {
            val viewer = Viewer.of(caller)
            val page = tables.periods.list(viewer, query)
            val counts = if (query.cursor == null) tables.periods.counts(viewer, query) else null
            PageView(page.rows.map { envelope(caller, tables.rows.toModel(it)) }, page.nextCursor, counts)
        }

    fun get(
        caller: Caller,
        id: UUID,
    ): RecordView<BookPeriod> = support.transactions.inFirm(caller.firmId) { envelope(caller, read(caller, id)) }

    fun history(
        caller: Caller,
        id: UUID,
        limit: Int,
        cursor: String?,
    ): HistoryPage = support.historyPage(RecordRef(caller.firmId, kind.type, id), limit, cursor)

    /** Opens the period that ends with [month]; 409 `later_period_closed` when a later one is not open. */
    fun create(
        caller: Caller,
        request: CreateRequest,
        entityId: UUID,
        month: YearMonth,
    ): RecordView<BookPeriod> {
        val id =
            creates.once(caller, request) {
                gate.homes.currencyOf(month.year, kind.key)
                val home = gate.enter(caller, entityId)
                if (gate.locks.shutFrom(home.firmId, home.entityId, kind, month) != null) throw LaterPeriodClosedException()
                val now = support.now()
                val record =
                    Stored(UUID.randomUUID(), home.firmId, home.clientId, entityId, 1, MonthStatus.OPEN, BookPeriod(month), now, now)
                tables.periods.insert(tables.rows.toRow(record))
                support.history(kind.type, record, support.created(caller))
                record.id
            }
        return get(caller, id)
    }

    /** Ticks the points of the checklist a person can confirm, while the year is open. */
    fun confirm(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
        confirmed: Set<String>,
    ): RecordView<BookPeriod> =
        support.transactions.inFirm(caller.firmId) {
            val current = locked(caller, id, ifMatch)
            requireUnlocked(bookLockOf(current))
            if (!BookChecks.CONFIRMED_BY_PERSON.containsAll(confirmed)) throw ValidationFailedException("confirmed", "invalid")
            if (confirmed == current.data.confirmed) return@inFirm envelope(caller, current)
            val updated = save(current.copy(data = current.data.copy(confirmed = confirmed)))
            support.history(kind.type, updated, support.edited(caller, listOf("confirmed")))
            envelope(caller, updated)
        }

    /** Removes a period opened by mistake: open and never closed. */
    fun delete(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ) = support.transactions.inFirm(caller.firmId) {
        val current = locked(caller, id, ifMatch)
        requireUnlocked(bookLockOf(current))
        if (current.data.steps.closes > 0) throw DeleteNotAllowedException("was_closed")
        tables.periods.delete(caller.firmId, id)
        support.history(kind.type, current, HistoryLine(support.now(), caller.actorId, HistoryKind.DELETED))
    }

    fun move(
        caller: Caller,
        id: UUID,
        command: MoveCommand,
    ): RecordView<BookPeriod> =
        support.transactions.inFirm(caller.firmId) {
            val current = locked(caller, id, command.ifMatch)
            val context = moveOf(caller, current)
            val move = support.allowed(machine, current, command.to, context, caller)
            if (move.to == MonthStatus.CHECKED) requireComplete(current)
            if (move.key == MonthStatus.REOPEN) requireNothingLater(current)
            val steps = MonthMoves.after(current.data.steps, current.status, command, Step(caller.sub, support.now()))
            val updated = save(current.copy(status = move.to, data = current.data.copy(steps = steps)))
            if (move.to == MonthStatus.CLOSED) keep(caller, updated)
            support.history(
                kind.type,
                updated,
                support.moved(caller, current.status, move.to, MonthMoves.note(move.key, context.alone, steps)),
            )
            figures.metrics.booksMoved(kind.key, move.to)
            envelope(caller, updated)
        }

    private fun requireComplete(period: Stored<BookPeriod>) {
        val missing = figures.checks.of(kind, period, balance(period)).filter { it.blocking }
        if (missing.isNotEmpty()) throw PeriodIncompleteException(missing.map { it.code })
    }

    /** A period is not reopened under a later one whose balances start from it, nor a month under its closed year. */
    private fun requireNothingLater(period: Stored<BookPeriod>) {
        val later = gate.locks.shutFrom(period.firmId, period.entityId, kind, period.data.month.plusMonths(1))
        val year =
            if (kind == BookPeriodKind.YEAR) {
                null
            } else {
                gate.locks.shutFrom(period.firmId, period.entityId, BookPeriodKind.YEAR, period.data.month)
            }
        if (later != null || year != null) throw LaterPeriodClosedException()
    }

    private fun keep(
        caller: Caller,
        period: Stored<BookPeriod>,
    ) {
        val balance = balance(period)
        val checksum = sha256(tables.json.writeValueAsBytes(balance))
        val revision = period.data.steps.closes
        val snapshot = BookSnapshot(UUID.randomUUID(), period.id, revision, balance, checksum, support.now(), caller.sub)
        tables.snapshots.insert(homeOf(period), snapshot)
    }

    private fun homeOf(period: Stored<BookPeriod>) = BookHome(period.firmId, period.clientId, period.entityId)

    private fun balance(period: Stored<BookPeriod>): TrialBalance {
        val last = period.data.month
        return figures.reads.balance(homeOf(period), BookSpan(kind.first(last), last, gate.homes.currencyOf(last.year, kind.key)))
    }

    /** The checklist and the trial balance: of the last close while the period is closed, of this moment otherwise. */
    fun view(
        caller: Caller,
        id: UUID,
    ): BookPeriodView =
        support.transactions.inFirm(caller.firmId) {
            val period = read(caller, id)
            val kept = if (period.status in MonthStatus.DONE) tables.snapshots.of(caller.firmId, id).firstOrNull() else null
            val balance = kept?.balance ?: balance(period)
            val checklist = if (kept == null) figures.checks.of(kind, period, balance) else emptyList()
            BookPeriodView(envelope(caller, period), checklist, balance, kept?.revision)
        }

    /** Every close, newest first. */
    fun snapshots(
        caller: Caller,
        id: UUID,
    ): List<BookSnapshot> =
        support.transactions.inFirm(caller.firmId) {
            read(caller, id)
            tables.snapshots.of(caller.firmId, id)
        }

    private fun read(
        caller: Caller,
        id: UUID,
    ): Stored<BookPeriod> = tables.periods.find(caller.firmId, id)?.let(tables.rows::toModel) ?: throw NotFoundException()

    /** The books held, then the period locked at the version the caller read. */
    private fun locked(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ): Stored<BookPeriod> {
        val found = read(caller, id)
        gate.locks.hold(found.firmId, found.entityId)
        val record = tables.periods.lock(caller.firmId, id)?.let(tables.rows::toModel) ?: throw NotFoundException()
        IfMatch.require(ifMatch, record.version)
        return record
    }

    private fun save(changed: Stored<BookPeriod>): Stored<BookPeriod> {
        val next = changed.copy(version = changed.version + 1, updatedAt = support.now())
        tables.periods.update(tables.rows.toRow(next))
        return next
    }

    private fun moveOf(
        caller: Caller,
        record: Stored<BookPeriod>,
    ) = figures.settings.monthMove(caller, record.status, record.data.steps.checked)

    private fun envelope(
        caller: Caller,
        record: Stored<BookPeriod>,
    ): RecordView<BookPeriod> {
        val open = record.status == MonthStatus.OPEN && caller.may(AccountingPermissions.WRITE)
        val edit = RecordAction("edit", ActionKind.EDIT).takeIf { open && kind == BookPeriodKind.YEAR }
        val delete = RecordAction("delete", ActionKind.DELETE).takeIf { open && record.data.steps.closes == 0 }
        val moves = machine.actions(record.status, moveOf(caller, record), caller::may)
        return RecordView(kind.type, record, machine.status(record.status), listOfNotNull(edit, delete) + moves, bookLockOf(record))
    }
}
