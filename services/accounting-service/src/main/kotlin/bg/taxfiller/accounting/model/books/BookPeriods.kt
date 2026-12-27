package bg.taxfiller.accounting.model.books

import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.month.MonthMove
import bg.taxfiller.accounting.model.month.MonthPermissions
import bg.taxfiller.accounting.model.month.MonthStatus
import bg.taxfiller.accounting.model.month.MonthSteps
import bg.taxfiller.records.LockReason
import bg.taxfiller.records.RecordLock
import bg.taxfiller.records.StateMachine
import java.time.Instant
import java.time.YearMonth
import java.util.UUID

/** A month of the books, or a year ([month] is then its last one). [confirmed]: the points of the checklist a person ticked. */
data class BookPeriod(
    val month: YearMonth,
    val steps: MonthSteps = MonthSteps(),
    val confirmed: Set<String> = emptySet(),
)

/** The two kinds of period of the books: the same steps, another machine and table. Only a year is filed. */
enum class BookPeriodKind(
    val type: String,
    val key: String,
    val machine: StateMachine<MonthMove>,
) {
    MONTH(RecordTypes.BOOK_MONTH, "month", MonthStatus.machine(RecordTypes.BOOK_MONTH, BOOK_PERMISSIONS, files = false)),
    YEAR(RecordTypes.BOOK_YEAR, "year", MonthStatus.machine(RecordTypes.BOOK_YEAR, BOOK_PERMISSIONS)),
    ;

    /** The first month of the period that ends with [last]. */
    fun first(last: YearMonth): YearMonth = if (this == YEAR) last.withMonth(1) else last
}

private val BOOK_PERMISSIONS = MonthPermissions(AccountingPermissions.WRITE, AccountingPermissions.CLOSE)

/** Why nothing dated in [record] is written now, or null while it is open. */
fun bookLockOf(record: Stored<BookPeriod>): RecordLock? =
    MonthStatus.lockOf(record.status, record.data.steps, LockReason.BOOKS_CHECKED, LockReason.BOOKS_CLOSED)

/** One point of the closing checklist: a code of `texts.yaml`, how many records it is about and whether it stops the check. */
data class ChecklistItem(
    val code: String,
    val count: Int = 1,
    val blocking: Boolean = true,
)

/** What a month or year was closed with. */
data class BookSnapshot(
    val id: UUID,
    val recordId: UUID,
    val revision: Int,
    val balance: TrialBalance,
    val checksum: String,
    val closedAt: Instant,
    val closedBy: String,
)

/** Everything the screen of a period shows; [snapshotRevision] null: the balance is of this moment. */
data class BookPeriodView(
    val period: RecordView<BookPeriod>,
    val checklist: List<ChecklistItem>,
    val balance: TrialBalance,
    val snapshotRevision: Int?,
)
