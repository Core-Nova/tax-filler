package bg.taxfiller.accounting.service.books

import bg.taxfiller.accounting.entity.EntityRecordRow
import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.ListQuery
import bg.taxfiller.accounting.model.PageView
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.Viewer
import bg.taxfiller.accounting.model.books.AccountRole
import bg.taxfiller.accounting.model.books.BankMatch
import bg.taxfiller.accounting.model.books.BankMovement
import bg.taxfiller.accounting.model.books.BookHome
import bg.taxfiller.accounting.model.books.MovementFilter
import bg.taxfiller.accounting.model.books.MovementStatus
import bg.taxfiller.accounting.model.books.MovementView
import bg.taxfiller.accounting.repository.books.BankStore
import bg.taxfiller.accounting.repository.books.Condition
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.FieldErrors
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
import bg.taxfiller.web.NotFoundException
import java.math.BigDecimal
import java.util.UUID

/** The movements of one statement a caller passes in, for one account of the company. */
data class StatementImport(
    val entityId: UUID,
    val movements: List<BankMovement>,
)

/** How many movements were stored, and how many of the statement were there already. */
data class ImportedStatement(
    val created: Int,
    val known: Int,
)

/** Bank movements: stored as the statement says them, never changed, and dealt with one by one by a person. */
class MovementService(
    private val store: BankStore,
    private val rows: SealedRecords<BankMovement>,
    private val chart: ChartOfAccounts,
    private val gate: BookGate,
    private val creates: IdempotentCreates,
) {
    private val support = gate.support

    /** Stores the movements of a statement that are not stored yet: sending it again changes nothing. */
    fun import(
        caller: Caller,
        request: CreateRequest,
        statement: StatementImport,
    ): ImportedStatement {
        val sent = statement.movements
        if (sent.isEmpty()) throw ValidationFailedException("movements", "required")
        if (sent.size > MAX_MOVEMENTS) throw ValidationFailedException("movements", "too_many")
        if (sent.map { it.position }.distinct().size < sent.size) throw ValidationFailedException("movements", "duplicate_position")
        val created =
            creates.many(caller, request) {
                val home = gate.enter(caller, statement.entityId)
                requireFits(home, sent)
                val known = store.positions(home.firmId, home.entityId, sent.first().statementId)
                sent.filter { it.position !in known }.map { insert(caller, home, it) }
            }
        return ImportedStatement(created.size, sent.size - created.size)
    }

    private fun requireFits(
        home: BookHome,
        movements: List<BankMovement>,
    ) {
        val account = chart.of(home).active(movements.first().accountId)
        if (account == null) throw ValidationFailedException("accountId", "not_found")
        if (account.data.role != AccountRole.BANK && account.data.role != AccountRole.CASH) {
            throw ValidationFailedException("accountId", "not_a_bank_account")
        }
        val errors = FieldErrors()
        movements.forEachIndexed { i, movement -> check(errors, "movements[$i]", movement) }
        errors.throwIfAny()
    }

    private fun check(
        errors: FieldErrors,
        path: String,
        movement: BankMovement,
    ) {
        errors.require(movement.position >= 0, "$path.position", "invalid")
        errors.require(movement.amount.signum() != 0 && BookRules.fits(movement.amount), "$path.amount", "invalid")
        errors.require(BookRules.CURRENCY.matches(movement.currency), "$path.currency", "invalid")
        errors.require((movement.counterpartyName?.length ?: 0) <= TEXT_MAX, "$path.counterpartyName", "too_long")
        errors.require((movement.counterpartyIban?.length ?: 0) <= IBAN_MAX, "$path.counterpartyIban", "too_long")
        errors.require((movement.reference?.length ?: 0) <= TEXT_MAX, "$path.reference", "too_long")
        errors.require((movement.entryKey?.length ?: 0) <= KEY_MAX, "$path.entryKey", "too_long")
        val books = movement.bookAmount
        val foreign = movement.currency != gate.homes.currencyOf(movement.bookingDate, "$path.bookingDate")
        errors.require(!foreign || books != null, "$path.bookAmount", "required")
        val same = books == null || (books.signum() == movement.amount.signum() && BookRules.fits(books))
        errors.require(same && (foreign || books == null), "$path.bookAmount", "invalid")
    }

    private fun insert(
        caller: Caller,
        home: BookHome,
        movement: BankMovement,
    ): UUID {
        val now = support.now()
        val stored = movement.copy(amount = BookRules.money(movement.amount), bookAmount = movement.bookAmount?.let(BookRules::money))
        val id = UUID.randomUUID()
        val record = Stored(id, home.firmId, home.clientId, home.entityId, 1, MovementStatus.OPEN, stored, now, now)
        store.insert(rows.seal(record))
        support.history(RecordTypes.BANK_MOVEMENT, record, support.created(caller))
        return id
    }

    fun list(
        caller: Caller,
        query: ListQuery,
        filter: MovementFilter,
    ): PageView<BankMovement> =
        support.transactions.inFirm(caller.firmId) {
            val viewer = Viewer.of(caller)
            val conditions =
                listOf(
                    Condition("t.account_id = :account", "account", filter.account),
                    Condition("t.statement_id = :statement", "statement", filter.statement),
                    Condition("t.booked_on >= :from", "from", filter.from?.toString()),
                    Condition("t.booked_on <= :to", "to", filter.to?.toString()),
                )
            val page = store.list(viewer, query, conditions)
            val counts = if (query.cursor == null) store.counts(viewer, query) else null
            PageView(rows.open(caller.firmId, page.rows).map { envelope(caller, it) }, page.nextCursor, counts)
        }

    fun get(
        caller: Caller,
        id: UUID,
    ): MovementView = support.transactions.inFirm(caller.firmId) { view(caller, read(caller, id)) }

    fun history(
        caller: Caller,
        id: UUID,
        limit: Int,
        cursor: String?,
    ): HistoryPage = support.historyPage(RecordRef(caller.firmId, RecordTypes.BANK_MOVEMENT, id), limit, cursor)

    /** `ignore` and `restore`: a person says that the books do not need the movement, or that they do. */
    fun move(
        caller: Caller,
        id: UUID,
        command: MoveCommand,
    ): MovementView =
        support.transactions.inFirm(caller.firmId) {
            val current = locked(caller, id, command.ifMatch)
            val move = support.allowed(MovementStatus.MACHINE, current, command.to, Unit, caller)
            view(caller, save(caller, current, move.to))
        }

    /** Removes a movement nobody dealt with yet. */
    fun delete(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ) = support.transactions.inFirm(caller.firmId) {
        val current = locked(caller, id, ifMatch)
        if (store.matches(caller.firmId, listOf(id)).isNotEmpty()) throw DeleteNotAllowedException("matched")
        store.delete(caller.firmId, id)
        rows.forget(current)
        support.history(RecordTypes.BANK_MOVEMENT, current, HistoryLine(support.now(), caller.actorId, HistoryKind.DELETED))
    }

    /** The movement or 404, in the caller's transaction. */
    fun read(
        caller: Caller,
        id: UUID,
    ): Stored<BankMovement> = store.find(caller.firmId, id)?.let(rows::open) ?: throw NotFoundException()

    /** The movement locked for a change; with [ifMatch] at the version the caller read. The books are held first. */
    fun locked(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ): Stored<BankMovement> {
        val found = store.find(caller.firmId, id) ?: throw NotFoundException()
        gate.locks.hold(found.firmId, found.entityId)
        val record = lock(found) ?: throw NotFoundException()
        IfMatch.require(ifMatch, record.version)
        return record
    }

    private fun lock(row: EntityRecordRow) = store.lock(row.firmId, row.id)?.let(rows::open)

    /** The movements [ids] of [home]'s company, locked; the books are held by the caller. */
    fun lockAll(
        home: BookHome,
        ids: List<UUID>,
    ): List<Stored<BankMovement>> =
        ids.distinct().map { id ->
            store.lock(home.firmId, id)?.takeIf { it.entityId == home.entityId }?.let(rows::open)
                ?: throw ValidationFailedException("refs", "not_found")
        }

    /** What of the movement no accepted entry covers yet, without its sign. */
    fun left(movement: Stored<BankMovement>): BigDecimal =
        movement.data.inBooks.abs() - store.matches(movement.firmId, listOf(movement.id)).sumOf { it.amount }

    /** Notes that [match] covers a part of [movement]; its status follows. */
    fun cover(
        caller: Caller,
        movement: Stored<BankMovement>,
        match: BankMatch,
    ): Stored<BankMovement> {
        store.addMatch(BookHome(movement.firmId, movement.clientId, movement.entityId), match)
        return follow(caller, movement)
    }

    /** Forgets [match] of [movement]; its status follows. */
    fun uncover(
        caller: Caller,
        movement: Stored<BankMovement>,
        match: BankMatch,
    ): Stored<BankMovement> {
        store.removeMatch(movement.firmId, match.id)
        return follow(caller, movement)
    }

    fun matchOf(
        movement: Stored<BankMovement>,
        id: UUID,
    ): BankMatch = store.matches(movement.firmId, listOf(movement.id)).firstOrNull { it.id == id } ?: throw NotFoundException()

    private fun follow(
        caller: Caller,
        movement: Stored<BankMovement>,
    ): Stored<BankMovement> {
        val left = left(movement)
        val status =
            when {
                left.signum() == 0 -> MovementStatus.MATCHED
                left.compareTo(movement.data.inBooks.abs()) == 0 -> MovementStatus.OPEN
                else -> MovementStatus.PARTLY
            }
        return save(caller, movement, status)
    }

    private fun save(
        caller: Caller,
        movement: Stored<BankMovement>,
        status: String,
    ): Stored<BankMovement> {
        val next = movement.copy(version = movement.version + 1, status = status, updatedAt = support.now())
        store.update(rows.seal(next))
        support.history(RecordTypes.BANK_MOVEMENT, next, support.moved(caller, movement.status, status))
        return next
    }

    fun view(
        caller: Caller,
        record: Stored<BankMovement>,
    ): MovementView {
        val matches = store.matches(record.firmId, listOf(record.id))
        val seen = record.data.entryKey?.let { it in store.repeatedKeys(record.firmId, record.entityId, listOf(it)) } ?: false
        return MovementView(envelope(caller, record), matches, record.data.inBooks.abs() - matches.sumOf { it.amount }, seen)
    }

    private fun envelope(
        caller: Caller,
        record: Stored<BankMovement>,
    ): RecordView<BankMovement> {
        val may = caller.may(AccountingPermissions.WRITE)
        val waiting = record.status == MovementStatus.OPEN || record.status == MovementStatus.PARTLY
        val actions =
            listOfNotNull(
                RecordAction("match", ActionKind.COMMAND).takeIf { may && waiting },
                RecordAction("undo", ActionKind.COMMAND).takeIf { may && record.status in COVERED },
                RecordAction("delete", ActionKind.DELETE).takeIf { may && record.status !in COVERED },
            )
        val machine = MovementStatus.MACHINE
        val moves = machine.actions(record.status, Unit, caller::may)
        return RecordView(RecordTypes.BANK_MOVEMENT, record, machine.status(record.status), actions + moves, null)
    }

    private companion object {
        const val MAX_MOVEMENTS = 1000
        const val TEXT_MAX = 500
        const val IBAN_MAX = 34
        const val KEY_MAX = 64
        val COVERED = setOf(MovementStatus.PARTLY, MovementStatus.MATCHED)
    }
}
