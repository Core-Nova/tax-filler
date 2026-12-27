package bg.taxfiller.accounting.model.payroll

import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.EngineNote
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
import java.time.LocalDate
import java.time.YearMonth
import java.util.UUID

/** What a month costs, over everyone: sums of tax-engine's amounts. */
data class RunTotals(
    val people: Int,
    val gross: BigDecimal,
    val nonTaxable: BigDecimal,
    val employeeContributions: BigDecimal,
    val tax: BigDecimal,
    val deductions: BigDecimal,
    val net: BigDecimal,
    val employerContributions: BigDecimal,
    val employerCost: BigDecimal,
    val accounts: List<AccountSum>,
)

/** When the month was last computed, by whom, and the state of its records then ([stamp]). */
data class ComputedMark(
    val at: Instant,
    val by: String,
    val stamp: String,
    val currency: String,
    val blocked: Boolean,
    val totals: RunTotals,
)

/** One payroll month of a client employer. The results themselves are sealed apart from it, per run and per close. */
data class PayrollRun(
    val month: YearMonth,
    val figures: RunFigures = RunFigures(),
    val steps: MonthSteps = MonthSteps(),
    val computed: ComputedMark? = null,
    /** The snapshot the last filing was made from: what a correction is compared with. */
    val filedRevision: Int? = null,
)

/** What a person enters for one contract in one month; everything else comes from the contract and the absences. */
data class RunInput(
    val items: List<KindAmount> = emptyList(),
    val deductions: List<KindAmount> = emptyList(),
    /** Only when the days are not those of the calendar (averaged working time). */
    val daysWorked: Int? = null,
    val hoursWorked: Int? = null,
    val overtimeHours: Int? = null,
    val averagingMonths: Int? = null,
    val averagingOrder: Int? = null,
    /** Insurable income of the month with another employer, before this one. */
    val insurableElsewhere: BigDecimal? = null,
    val garnishmentLimit: BigDecimal? = null,
    val leaveBalance: Int? = null,
    val unpaidDaysBefore: Int = 0,
    val changeExplained: Boolean = false,
)

/** [input] of [contractId]; [id] names the sealed row. */
data class StoredInput(
    val id: UUID,
    val contractId: UUID,
    val version: Int,
    val input: RunInput,
)

/** A part of the month one basic pay holds in: a raise in the middle of a month makes two. */
data class PayPart(
    val from: LocalDate,
    val to: LocalDate,
    val basicPay: BigDecimal,
    val workedDays: Int,
)

/** One person's pay on one ground in one month, as it was when the month was computed. */
data class Payslip(
    /** The contract or the payment. */
    val ref: UUID,
    val kind: String,
    val personId: UUID,
    val personName: String,
    val contractNumber: String?,
    val positionName: String?,
    /** More than one when the pay changed inside the month. */
    val parts: List<PayPart>,
    val absences: List<AbsenceDays>,
    val pay: ComputedPay?,
    val civil: ComputedCivil?,
) {
    /** The person's insurable income on this ground: what the next ground has less of the cap. */
    fun insurable(): BigDecimal = pay?.insurable?.amount ?: civil?.insurable ?: BigDecimal.ZERO

    fun blocked(): Boolean = pay?.blocked ?: false

    companion object {
        const val EMPLOYMENT = "employment"
        const val CIVIL = "civil"
    }
}

/** How much more (or less) an account is owed than what was filed. */
data class AccountChange(
    val account: String,
    val filed: BigDecimal,
    val now: BigDecimal,
    val difference: BigDecimal,
)

/**
 * What must be sent after a month that was filed is changed: the rows of declaration 1 that correct, delete or add, and
 * the difference by account. Declaration 6 for the difference is not built: which column it takes is a person's decision.
 */
data class RunCorrection(
    val ofRevision: Int,
    val declaration1: List<Declaration1>,
    val accounts: List<AccountChange>,
    val findings: List<PayrollFinding>,
    val verify: List<EngineNote>,
)

/** What an earlier filing of the month was made from: close [revision] and its [result]. */
data class FiledResult(
    val revision: Int,
    val result: RunResult,
)

/** Everything a month was computed to; sealed at rest. [entries] are the requests behind declaration 1. */
data class RunResult(
    val pack: PackInfo,
    val stamp: String,
    val slips: List<Payslip>,
    val entries: List<DeclarationEntry>,
    val declarations: ComputedDeclarations,
    val correction: RunCorrection?,
    val totals: RunTotals,
) {
    fun blocked(): Boolean = declarations.blocked || slips.any { it.blocked() }

    /** Every finding once: tax-engine says those of a payslip again with the declarations. */
    fun findings(): List<PayrollFinding> {
        val ofSlips =
            slips.flatMap { slip ->
                slip.pay
                    ?.findings
                    .orEmpty()
                    .map { it.copy(ref = slip.ref.toString()) }
            }
        return (ofSlips + declarations.findings + correction?.findings.orEmpty()).distinct()
    }
}

/** One close of a payroll month, without its sealed result. */
data class PayrollSnapshot(
    val id: UUID,
    val runId: UUID,
    val revision: Int,
    val pack: PackInfo,
    val totals: RunTotals,
    val checksum: String,
    val closedAt: Instant,
    val closedBy: String,
)

/** Everything the payroll month's screen shows. [stale]: something changed since [result] was computed. */
data class RunMonthView(
    val run: RecordView<PayrollRun>,
    val missing: List<MissingItem>,
    val stale: Boolean,
    val result: RunResult?,
    val snapshotRevision: Int?,
)

/** A result and the close it was kept by; [revision] null: the month's last computation. */
data class ShownResult(
    val revision: Int?,
    val result: RunResult,
)

/** What was entered for one contract of the month; [entered] false: nothing yet, [input] is empty. */
data class ContractInput(
    val contractId: UUID,
    val personId: UUID,
    val personName: String,
    val contractNumber: String,
    val entered: Boolean,
    val input: RunInput,
)

object PayrollMissing {
    const val NO_PEOPLE = "no_people"
    const val PERSON_IDENTIFIER = "person_identifier"
    const val EMPLOYER_IDENTIFIER = "employer_identifier"
    const val TERMS_CHANGED = "terms_changed_mid_month"
    const val TOO_MANY = "too_many_people"
    const val PREVIOUS_MONTH_OPEN = "previous_month_open"
}

/** The payroll month: a [MonthStatus] machine with its own permissions. */
object RunStatus {
    val MACHINE =
        MonthStatus.machine(
            RecordTypes.PAYROLL_RUN,
            MonthPermissions(AccountingPermissions.PAYROLL_WRITE, AccountingPermissions.PAYROLL_CLOSE),
        )

    fun lockOf(record: Stored<PayrollRun>): RecordLock? =
        MonthStatus.lockOf(record.status, record.data.steps, LockReason.PAYROLL_RUN_CHECKED, LockReason.PAYROLL_RUN_CLOSED)
}
