package bg.taxfiller.accounting.model.corporate

import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.MissingItem
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.month.MonthPermissions
import bg.taxfiller.accounting.model.month.MonthStatus
import bg.taxfiller.accounting.model.month.MonthSteps
import bg.taxfiller.records.LockReason
import bg.taxfiller.records.RecordLock
import java.math.BigDecimal
import java.time.Instant
import java.util.UUID

/** When the year was last computed, by whom and to what. [stale]: something was entered since. */
data class YearComputed(
    val at: Instant,
    val by: String,
    val currency: String,
    val blocked: Boolean,
    val totalDue: BigDecimal,
    val taxLoss: BigDecimal,
    val stale: Boolean = false,
)

/** One tax year of a client company: what was entered, what it was computed to last, and its steps. */
data class CorporateYear(
    val taxYear: Int,
    val inputs: CorporateInputs = CorporateInputs(),
    val computed: YearComputed? = null,
    val steps: MonthSteps = MonthSteps(),
)

/** What a close keeps: exactly what was entered and what it was computed to. */
data class ClosedYear(
    val inputs: CorporateInputs,
    val result: CorporateResult,
)

/** One close of a year. */
data class YearSnapshot(
    val id: UUID,
    val yearId: UUID,
    val revision: Int,
    val packVersion: String,
    val packChecksum: String,
    val currency: String,
    val content: ClosedYear,
    val checksum: String,
    val closedAt: Instant,
    val closedBy: String,
)

/** Everything the screen of a year shows; [snapshotRevision] null: [result] is the last computation, not a close. */
data class CorporateYearView(
    val year: RecordView<CorporateYear>,
    val missing: List<MissingItem>,
    val result: CorporateResult?,
    val snapshotRevision: Int?,
)

object CorporateMissing {
    const val STATEMENTS = "statements"

    /** The year before is there and not closed yet: its registers cannot be carried here. */
    const val PREVIOUS_YEAR_OPEN = "previous_year_open"

    /** The losses, open differences or assets here are not those the year before was closed with. */
    const val OPENING_DIFFERS = "opening_differs"
}

/** A company's tax year goes through the steps of a month ([MonthStatus]) with the permissions of the books. */
object CorporateYearStatus {
    val MACHINE =
        MonthStatus.machine(RecordTypes.CORPORATE_YEAR, MonthPermissions(AccountingPermissions.WRITE, AccountingPermissions.CLOSE))

    fun lockOf(record: Stored<CorporateYear>): RecordLock? =
        MonthStatus.lockOf(record.status, record.data.steps, LockReason.CORPORATE_YEAR_CHECKED, LockReason.CORPORATE_YEAR_CLOSED)
}
