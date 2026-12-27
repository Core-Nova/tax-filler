package bg.taxfiller.accounting.model.vat

import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.records.LockReason
import bg.taxfiller.records.RecordLock
import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth

/** Who did a step of the month and when (account ids). */
data class Step(
    val by: String,
    val at: Instant,
)

/** How the month was filed with the tax authority. */
data class Filing(
    val incomingNumber: String,
    val date: LocalDate,
    val by: String,
)

/**
 * One VAT month of an entity. [enteredCells] and [carriedCredit] are the numbers a person decides (tax-engine says which
 * cells those are); without a [carriedCredit] the previous month's snapshot gives it. [closes] counts the snapshots.
 */
data class VatPeriod(
    val month: YearMonth,
    val enteredCells: Map<String, BigDecimal> = emptyMap(),
    val carriedCredit: BigDecimal? = null,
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
)

/** What a move of a VAT month is decided on. */
data class PeriodMove(
    val caller: Caller,
    val record: Stored<VatPeriod>,
    val approvalRequired: Boolean,
    /** Whether the caller is the firm's only active member: only then may they approve what they checked. */
    val soleMember: () -> Boolean,
)

/**
 * The VAT month: `open` (entries change), `checked` (complete, no blocking finding), `approved` (by a second person),
 * `closed` (numbered, computed, files made), `filed`. Reopening needs a reason and keeps every snapshot.
 */
object PeriodStatus {
    const val OPEN = "open"
    const val CHECKED = "checked"
    const val APPROVED = "approved"
    const val CLOSED = "closed"
    const val FILED = "filed"

    const val CHECK = "check"
    const val APPROVE = "approve"
    const val CLOSE = "close"
    const val FILE = "file"
    const val REOPEN = "reopen"

    const val REASON = "reason"
    const val INCOMING_NUMBER = "incomingNumber"
    const val FILED_ON = "filedOn"

    /** The identifier of the person who files: goes into the file, never into a column, a history line or a log. */
    const val DECLARANT_ID = "declarantId"

    val MACHINE =
        StateMachine<PeriodMove>(
            RecordTypes.VAT_PERIOD,
            mapOf(
                OPEN to Tone.INFO,
                CHECKED to Tone.WARNING,
                APPROVED to Tone.WARNING,
                CLOSED to Tone.SUCCESS,
                FILED to Tone.SUCCESS,
            ),
            listOf(
                Transition(CHECK, setOf(OPEN), CHECKED, AccountingPermissions.WRITE),
                Transition("back_to_open", setOf(CHECKED, APPROVED), OPEN, AccountingPermissions.WRITE),
                Transition(APPROVE, setOf(CHECKED), APPROVED, AccountingPermissions.CLOSE, guard = ::reviewerRefused),
                Transition(
                    CLOSE,
                    setOf(CHECKED, APPROVED),
                    CLOSED,
                    AccountingPermissions.CLOSE,
                    listOf(DECLARANT_ID),
                    guard = { if (it.record.status == CHECKED && it.approvalRequired) "approval_required" else null },
                ),
                Transition(FILE, setOf(CLOSED), FILED, AccountingPermissions.CLOSE, listOf(INCOMING_NUMBER, FILED_ON)),
                Transition(REOPEN, setOf(CLOSED, FILED), OPEN, AccountingPermissions.CLOSE, listOf(REASON)),
            ),
        )

    /** Why the ledgers of the month do not change now, or null while it is open. */
    fun lockOf(record: Stored<VatPeriod>): RecordLock? =
        when (record.status) {
            OPEN -> null
            CHECKED, APPROVED -> RecordLock(LockReason.VAT_PERIOD_CHECKED, record.data.checked?.at)
            else -> RecordLock(LockReason.VAT_PERIOD_CLOSED, record.data.closed?.at)
        }

    /** Whether [move] is an approval by the person who checked, allowed because nobody else is in the firm. */
    fun approvedAlone(move: PeriodMove): Boolean =
        move.record.data.checked
            ?.by == move.caller.sub

    private fun reviewerRefused(move: PeriodMove): String? = if (approvedAlone(move) && !move.soleMember()) "reviewer_must_differ" else null
}
