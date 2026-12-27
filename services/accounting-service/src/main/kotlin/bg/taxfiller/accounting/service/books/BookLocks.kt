package bg.taxfiller.accounting.service.books

import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.books.BookHome
import bg.taxfiller.accounting.model.books.BookPeriod
import bg.taxfiller.accounting.model.books.BookPeriodKind
import bg.taxfiller.accounting.model.books.bookLockOf
import bg.taxfiller.accounting.model.month.MonthStatus
import bg.taxfiller.accounting.repository.MonthStore
import bg.taxfiller.accounting.repository.books.JournalStore
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.records.requireUnlocked
import java.time.LocalDate
import java.time.YearMonth
import java.util.UUID

/** The months and years of the books. */
data class BookPeriodStores(
    val months: MonthStore,
    val years: MonthStore,
) {
    fun of(kind: BookPeriodKind): MonthStore = if (kind == BookPeriodKind.YEAR) years else months
}

/**
 * Keeps the books of one entity still while they are written or closed: one writer at a time, and nothing dated in or
 * before a month that was checked or closed, because every later balance starts from it.
 */
class BookLocks(
    private val periods: BookPeriodStores,
    private val journal: JournalStore,
    private val rows: RecordRowMapper<BookPeriod>,
) {
    fun hold(
        firmId: UUID,
        entityId: UUID,
    ) = journal.lockEntity(firmId, entityId)

    /** Holds the books and fails with 409 `record_locked` when [day] lies in or before a period that is not open. */
    fun requireOpen(
        firmId: UUID,
        entityId: UUID,
        day: LocalDate,
    ) {
        hold(firmId, entityId)
        BookPeriodKind.entries.forEach { kind ->
            requireUnlocked(shutFrom(firmId, entityId, kind, YearMonth.from(day))?.let(::bookLockOf))
        }
    }

    /** The first period of [kind] ending in or after [month] that is not open, or null. */
    fun shutFrom(
        firmId: UUID,
        entityId: UUID,
        kind: BookPeriodKind,
        month: YearMonth,
    ): Stored<BookPeriod>? =
        periods
            .of(kind)
            .ofEntity(firmId, entityId)
            .map(rows::toModel)
            .firstOrNull { it.status != MonthStatus.OPEN && it.data.month >= month }
}

/** The way into a company's books for a write: the company, the right to it, and nobody else writing at the same time. */
class BookGate(
    val homes: BookHomes,
    val locks: BookLocks,
    val support: RecordSupport,
) {
    /** In the caller's transaction, until its end. */
    fun enter(
        caller: Caller,
        entityId: UUID,
    ): BookHome = homes.forWriting(caller, entityId).also { locks.hold(it.firmId, it.entityId) }
}
