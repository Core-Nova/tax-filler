package bg.taxfiller.accounting.model.vat

import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.month.Filing
import bg.taxfiller.accounting.model.month.MonthPermissions
import bg.taxfiller.accounting.model.month.MonthStatus
import bg.taxfiller.accounting.model.month.MonthSteps
import bg.taxfiller.accounting.model.month.Step
import bg.taxfiller.records.LockReason
import bg.taxfiller.records.RecordLock
import java.math.BigDecimal
import java.time.YearMonth

/**
 * One VAT month of an entity. [enteredCells] and [carriedCredit] are the numbers a person decides (tax-engine says which
 * cells those are); without a [carriedCredit] the previous month's snapshot gives it. [carriedCreditMonth] is the month it arose in.
 * [closes] counts the snapshots.
 */
data class VatPeriod(
    val month: YearMonth,
    val enteredCells: Map<String, BigDecimal> = emptyMap(),
    val carriedCredit: BigDecimal? = null,
    val carriedCreditMonth: YearMonth? = null,
    val checked: Step? = null,
    val approved: Step? = null,
    val closed: Step? = null,
    val filed: Filing? = null,
    val reopenReason: String? = null,
    val closes: Int = 0,
    /** A return of this month was filed before, so the next one is a correction. */
    val filedBefore: Boolean = false,
)

/** The figures of a month a person may change (`PATCH`). */
data class PeriodFigures(
    val enteredCells: Map<String, BigDecimal> = emptyMap(),
    val carriedCredit: BigDecimal? = null,
    val carriedCreditMonth: YearMonth? = null,
)

/**
 * The VAT month: a [MonthStatus] machine. Closing numbers the ledgers, computes the return and makes the files, and may
 * ask for the identifier of the person who files.
 */
object PeriodStatus {
    const val OPEN = MonthStatus.OPEN
    const val CLOSED = MonthStatus.CLOSED
    const val FILED = MonthStatus.FILED

    /** The identifier of the person who files: goes into the file, never into a column, a history line or a log. */
    const val DECLARANT_ID = "declarantId"

    val MACHINE =
        MonthStatus.machine(
            RecordTypes.VAT_PERIOD,
            MonthPermissions(AccountingPermissions.WRITE, AccountingPermissions.CLOSE),
            listOf(DECLARANT_ID),
        )

    /** Why the ledgers of the month do not change now, or null while it is open. */
    fun lockOf(record: Stored<VatPeriod>): RecordLock? =
        MonthStatus.lockOf(record.status, record.data.steps(), LockReason.VAT_PERIOD_CHECKED, LockReason.VAT_PERIOD_CLOSED)
}

/** What the month went through; a function, not a property, so it is not stored a second time. */
fun VatPeriod.steps() = MonthSteps(checked, approved, closed, filed, reopenReason, closes, filedBefore)

fun VatPeriod.with(steps: MonthSteps): VatPeriod =
    copy(
        checked = steps.checked,
        approved = steps.approved,
        closed = steps.closed,
        filed = steps.filed,
        reopenReason = steps.reopenReason,
        closes = steps.closes,
        filedBefore = steps.filedBefore,
    )
