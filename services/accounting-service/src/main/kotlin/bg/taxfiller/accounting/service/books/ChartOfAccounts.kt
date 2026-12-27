package bg.taxfiller.accounting.service.books

import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.books.AccountRole
import bg.taxfiller.accounting.model.books.AccountStatus
import bg.taxfiller.accounting.model.books.BookAccount
import bg.taxfiller.accounting.model.books.BookHome
import bg.taxfiller.accounting.repository.books.AccountStore
import java.util.UUID

/** The accounts of one company, by id and by number, as they are in the running transaction. */
class Chart(
    val accounts: List<Stored<BookAccount>>,
) {
    private val byId = accounts.associateBy { it.id }
    private val byCode = accounts.associateBy { it.data.code }

    fun byId(id: UUID): Stored<BookAccount>? = byId[id]

    /** The active account with number [code], or null. */
    fun active(code: String): Stored<BookAccount>? = byCode[code]?.takeIf { it.status == AccountStatus.ACTIVE }

    fun active(id: UUID): Stored<BookAccount>? = byId[id]?.takeIf { it.status == AccountStatus.ACTIVE }

    fun withRole(role: AccountRole): Stored<BookAccount>? =
        accounts.firstOrNull { it.data.role == role && it.status == AccountStatus.ACTIVE }
}

/** Reads a company's chart and starts it from the neutral list of the module. */
class ChartOfAccounts(
    private val store: AccountStore,
    private val rows: RecordRowMapper<BookAccount>,
    private val records: BookRecordService<BookAccount>,
    private val list: List<BookAccount>,
) {
    /** The chart of [home]'s company, in the caller's transaction. */
    fun of(home: BookHome): Chart = of(home.firmId, home.entityId)

    fun of(
        firmId: UUID,
        entityId: UUID,
    ): Chart = Chart(store.ofEntity(firmId, entityId).map(rows::toModel))

    /** Adds the accounts of the list the company of [home] has not yet, in the caller's transaction; says how many. */
    fun start(
        caller: Caller,
        home: BookHome,
    ): Int {
        val there =
            of(home)
                .accounts
                .map { it.data.code }
                .toSet()
        val missing = list.filter { it.code !in there }
        missing.forEach { records.insert(caller, home, it) }
        return missing.size
    }
}

/** Starts a company's chart for a person who asks for it. */
class ChartStarter(
    private val chart: ChartOfAccounts,
    private val gate: BookGate,
) {
    /** How many accounts were added; asking again adds only what is missing. */
    fun start(
        caller: Caller,
        entityId: UUID,
    ): Int = gate.support.transactions.inFirm(caller.firmId) { chart.start(caller, gate.enter(caller, entityId)) }
}
