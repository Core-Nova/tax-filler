package bg.taxfiller.accounting.mapper.payroll

import bg.taxfiller.accounting.dto.payroll.PayrollComputed
import bg.taxfiller.accounting.dto.payroll.PayrollDeclarationData
import bg.taxfiller.accounting.dto.payroll.PayrollRunData
import bg.taxfiller.accounting.dto.payroll.PayrollRunView
import bg.taxfiller.accounting.dto.payroll.PayrollSnapshotData
import bg.taxfiller.accounting.dto.payroll.PayslipDetail
import bg.taxfiller.accounting.dto.payroll.PayslipList
import bg.taxfiller.accounting.dto.payroll.PayslipSummary
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.model.EngineNote
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.payroll.PayrollRun
import bg.taxfiller.accounting.model.payroll.PayrollSnapshot
import bg.taxfiller.accounting.model.payroll.Payslip
import bg.taxfiller.accounting.model.payroll.RunMonthView
import bg.taxfiller.accounting.model.payroll.RunResult
import bg.taxfiller.accounting.model.payroll.ShownResult
import bg.taxfiller.records.RecordEnvelope
import java.math.BigDecimal

/** Payroll months, payslips and declarations, model and wire. */
class RunDtoMapper(
    private val requests: RequestMapper,
) {
    fun run(view: RecordView<PayrollRun>): RecordEnvelope<PayrollRunData> {
        val record = view.record
        val data = record.data
        val steps = data.steps
        return requests.envelope(
            view,
            PayrollRunData(
                entityId = record.entityId,
                clientId = record.clientId,
                period = data.month.toString(),
                paidIn = data.figures.paidIn?.toString(),
                notAccrued = data.figures.notAccrued,
                taxPaid = data.figures.taxPaid,
                computed = data.computed?.let { PayrollComputed(it.at, it.by, it.currency, it.blocked, it.totals) },
                checked = steps.checked,
                approved = steps.approved,
                closed = steps.closed,
                filed = steps.filed,
                reopenReason = steps.reopenReason,
                closes = steps.closes,
                filedBefore = steps.filedBefore,
                filedRevision = data.filedRevision,
            ),
        )
    }

    fun view(view: RunMonthView): PayrollRunView {
        val result = view.result
        return PayrollRunView(
            run = run(view.run),
            missing = view.missing,
            stale = view.stale,
            snapshotRevision = view.snapshotRevision,
            payslips = result?.slips.orEmpty().map(::summary),
            findings = result?.findings().orEmpty(),
            verify = result?.let { notes(it, { p -> p.pay?.verify ?: p.civil?.verify }, it.declarations.verify) }.orEmpty(),
            notChecked = result?.let { notes(it, { p -> p.pay?.notChecked ?: p.civil?.notChecked }, it.declarations.notChecked) }.orEmpty(),
            hasCorrection = result?.correction != null,
        )
    }

    private fun notes(
        result: RunResult,
        ofSlip: (Payslip) -> List<EngineNote>?,
        ofDeclarations: List<EngineNote>,
    ): List<EngineNote> = (result.slips.flatMap { ofSlip(it).orEmpty() } + ofDeclarations).distinctBy { it.key }

    fun payslips(shown: ShownResult): PayslipList =
        with(shown.result) { PayslipList(shown.revision, pack.currency, slips.map(::summary), totals) }

    private fun summary(slip: Payslip): PayslipSummary {
        val pay = slip.pay?.totals
        val civil = slip.civil
        return PayslipSummary(
            ref = slip.ref,
            kind = slip.kind,
            personId = slip.personId,
            personName = slip.personName,
            contractNumber = slip.contractNumber,
            gross = pay?.gross ?: civil?.income ?: BigDecimal.ZERO,
            employeeContributions = pay?.employeeContributions ?: civil?.employeeContributions ?: BigDecimal.ZERO,
            tax = pay?.tax ?: civil?.tax?.withheld ?: BigDecimal.ZERO,
            net = pay?.net ?: civil?.paidOut ?: BigDecimal.ZERO,
            employerCost = pay?.employerCost ?: civil?.payerCost ?: BigDecimal.ZERO,
            blocked = slip.blocked(),
        )
    }

    fun payslip(
        shown: ShownResult,
        slip: Payslip,
    ): PayslipDetail = PayslipDetail(shown.revision, shown.result.pack.currency, shown.result.pack.packVersion, slip)

    fun declarations(shown: ShownResult): PayrollDeclarationData =
        PayrollDeclarationData(
            shown.revision,
            Masks.declarations(shown.result.declarations),
            shown.result.correction?.let(Masks::correction),
        )

    fun snapshot(snapshot: PayrollSnapshot): PayrollSnapshotData =
        PayrollSnapshotData(
            revision = snapshot.revision,
            packVersion = snapshot.pack.packVersion,
            packChecksum = snapshot.pack.packChecksum,
            currency = snapshot.pack.currency,
            totals = snapshot.totals,
            checksum = snapshot.checksum,
            closedAt = snapshot.closedAt,
            closedBy = snapshot.closedBy,
        )
}
