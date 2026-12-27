package bg.taxfiller.accounting.dto.payroll

import bg.taxfiller.accounting.model.EngineNote
import bg.taxfiller.accounting.model.MissingItem
import bg.taxfiller.accounting.model.month.Filing
import bg.taxfiller.accounting.model.month.Step
import bg.taxfiller.accounting.model.payroll.ComputedDeclarations
import bg.taxfiller.accounting.model.payroll.ContractInput
import bg.taxfiller.accounting.model.payroll.PayrollFinding
import bg.taxfiller.accounting.model.payroll.Payslip
import bg.taxfiller.accounting.model.payroll.RunCorrection
import bg.taxfiller.accounting.model.payroll.RunTotals
import bg.taxfiller.accounting.model.payroll.TaxPaid
import bg.taxfiller.records.RecordEnvelope
import jakarta.validation.constraints.NotNull
import java.math.BigDecimal
import java.time.Instant
import java.time.YearMonth
import java.util.UUID

/** `PayrollRunCreate`. */
data class PayrollRunCreate(
    @field:NotNull val entityId: UUID? = null,
    @field:NotNull val period: YearMonth? = null,
)

/** `PayrollComputed`: when the month was last computed and to what in total. */
data class PayrollComputed(
    val at: Instant,
    val by: String,
    val currency: String,
    val blocked: Boolean,
    val totals: RunTotals,
)

/** `PayrollRunData`: one payroll month of an employer. */
data class PayrollRunData(
    val entityId: UUID,
    val clientId: UUID,
    val period: String,
    val paidIn: String?,
    val notAccrued: Boolean,
    val taxPaid: List<TaxPaid>,
    val computed: PayrollComputed?,
    val checked: Step?,
    val approved: Step?,
    val closed: Step?,
    val filed: Filing?,
    val reopenReason: String?,
    val closes: Int,
    val filedBefore: Boolean,
    val filedRevision: Int?,
)

/** `PayslipSummary`: one line of the payroll sheet. */
data class PayslipSummary(
    val ref: UUID,
    val kind: String,
    val personId: UUID,
    val personName: String,
    val contractNumber: String?,
    val gross: BigDecimal,
    val employeeContributions: BigDecimal,
    val tax: BigDecimal,
    val net: BigDecimal,
    val employerCost: BigDecimal,
    val blocked: Boolean,
)

/** `PayrollRunView`: everything the month's screen shows. */
data class PayrollRunView(
    val run: RecordEnvelope<PayrollRunData>,
    val missing: List<MissingItem>,
    val stale: Boolean,
    val snapshotRevision: Int?,
    val payslips: List<PayslipSummary>,
    val findings: List<PayrollFinding>,
    val verify: List<EngineNote>,
    val notChecked: List<EngineNote>,
    val hasCorrection: Boolean,
)

/** `PayslipList`: the payroll sheet of a month; [revision] null: the month's last computation. */
data class PayslipList(
    val revision: Int?,
    val currency: String,
    val items: List<PayslipSummary>,
    val totals: RunTotals,
)

/** `PayslipDetail`: one person's payslip as data. */
data class PayslipDetail(
    val revision: Int?,
    val currency: String,
    val packVersion: String,
    val payslip: Payslip,
)

/** `PayrollDeclarationData`: declarations 1 and 6 as checked data, identifiers masked, and what corrects a filed month. */
data class PayrollDeclarationData(
    val revision: Int?,
    val declarations: ComputedDeclarations,
    val correction: RunCorrection?,
)

/** `PayrollInputList`. */
data class PayrollInputList(
    val items: List<ContractInput>,
)

/** `PayrollSnapshot`: one close of the month. */
data class PayrollSnapshotData(
    val revision: Int,
    val packVersion: String,
    val packChecksum: String,
    val currency: String,
    val totals: RunTotals,
    val checksum: String,
    val closedAt: Instant,
    val closedBy: String,
)

/** `PayrollSnapshotList`, newest first. */
data class PayrollSnapshotList(
    val items: List<PayrollSnapshotData>,
)
