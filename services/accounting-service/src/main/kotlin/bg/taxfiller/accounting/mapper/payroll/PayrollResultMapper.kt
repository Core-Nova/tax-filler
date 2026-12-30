package bg.taxfiller.accounting.mapper.payroll

import bg.taxfiller.accounting.model.BgEn
import bg.taxfiller.accounting.model.EngineNote
import bg.taxfiller.accounting.model.Severity
import bg.taxfiller.accounting.model.payroll.AccountSum
import bg.taxfiller.accounting.model.payroll.ComputedCivil
import bg.taxfiller.accounting.model.payroll.ComputedDeclarations
import bg.taxfiller.accounting.model.payroll.ComputedPay
import bg.taxfiller.accounting.model.payroll.DayRange
import bg.taxfiller.accounting.model.payroll.Declaration1
import bg.taxfiller.accounting.model.payroll.Declaration6
import bg.taxfiller.accounting.model.payroll.IncomeTax
import bg.taxfiller.accounting.model.payroll.InsurableIncome
import bg.taxfiller.accounting.model.payroll.PackInfo
import bg.taxfiller.accounting.model.payroll.PayContribution
import bg.taxfiller.accounting.model.payroll.PayDays
import bg.taxfiller.accounting.model.payroll.PayLine
import bg.taxfiller.accounting.model.payroll.PayTotals
import bg.taxfiller.accounting.model.payroll.PayrollFinding
import bg.taxfiller.accounting.model.payroll.WorkCalendar
import bg.taxfiller.contracts.taxengine.CivilContractResult
import bg.taxfiller.contracts.taxengine.PayrollContribution
import bg.taxfiller.contracts.taxengine.PayrollDeclarations
import bg.taxfiller.contracts.taxengine.PayrollInsurable
import bg.taxfiller.contracts.taxengine.PayrollLayout
import bg.taxfiller.contracts.taxengine.PayrollLine
import bg.taxfiller.contracts.taxengine.PayrollNote
import bg.taxfiller.contracts.taxengine.PayrollResult
import bg.taxfiller.contracts.taxengine.PayrollTax
import bg.taxfiller.contracts.taxengine.PayrollTotals
import java.math.BigDecimal
import java.time.YearMonth
import bg.taxfiller.contracts.taxengine.PayrollFinding as EngineFinding

/** tax-engine's payroll answers as this service's records. An amount that is not a number fails (`engine_unavailable`). */
internal object PayrollResultMapper {
    /** The calendar of the pack; fails when its days off do not give the working days it states for every month. */
    fun calendar(layout: PayrollLayout): WorkCalendar {
        val calendar = WorkCalendar(layout.daysOff.map { it.date }.toSet())
        layout.months.forEach {
            val month = YearMonth.parse(it.month)
            val working = calendar.working(DayRange(month.atDay(1), month.atEndOfMonth())).size
            require(working == it.workingDays) { "the working days of a month do not add up" }
        }
        return calendar
    }

    fun pay(answer: PayrollResult): ComputedPay =
        ComputedPay(
            pack = PackInfo(answer.currency, answer.packVersion, answer.packChecksum),
            blocked = answer.blocked,
            days = with(answer.days) { PayDays(working, contract, worked, insured) },
            lines = answer.lines.map(::line),
            insurable = insurable(answer.insurable),
            contributions = answer.contributions.map(::contribution),
            tax = tax(answer.tax),
            totals = totals(answer.totals),
            findings = answer.findings.map(::finding),
            verify = answer.verify.map(::note),
            notChecked = answer.notChecked.map(::note),
        )

    fun civil(answer: CivilContractResult): ComputedCivil =
        with(answer.result) {
            ComputedCivil(
                pack = PackInfo(answer.currency, answer.packVersion, answer.packChecksum),
                income = BigDecimal(income),
                expensePercent = BigDecimal(expensePercent),
                expenses = BigDecimal(expenses),
                base = BigDecimal(base),
                insurance = insurance.lowercase(),
                insurable = BigDecimal(insurable),
                contributions = contributions.map(::contribution),
                tax = tax(tax),
                employeeContributions = BigDecimal(employeeContributions),
                payerContributions = BigDecimal(payerContributions),
                paidOut = BigDecimal(paidOut),
                payerCost = BigDecimal(payerCost),
                verify = answer.verify.map(::note),
                notChecked = answer.notChecked.map(::note),
                findings = findings.orEmpty().map(::finding),
            )
        }

    fun declarations(answer: PayrollDeclarations): ComputedDeclarations =
        ComputedDeclarations(
            pack = PackInfo(answer.currency, answer.packVersion, answer.packChecksum),
            blocked = answer.blocked,
            declaration1 = answer.declaration1.map { Declaration1(it.ref, it.fields) },
            declaration6 =
                answer.declaration6.map {
                    Declaration6(it.paymentKind, it.period, it.amounts.mapValues { (_, a) -> BigDecimal(a) }, it.date, it.correction)
                },
            accounts = answer.accounts.map { AccountSum(it.account.lowercase(), BigDecimal(it.amount)) },
            fileAvailable = answer.fileAvailable,
            fileNote = text(answer.fileNote),
            findings = answer.findings.map(::finding),
            verify = answer.verify.map(::note),
            notChecked = answer.notChecked.map(::note),
        )

    private fun line(line: PayrollLine): PayLine =
        PayLine(
            kind = line.kind,
            name = text(line.name),
            days = line.days,
            base = line.base?.let(::BigDecimal),
            percent = line.percent?.let(::BigDecimal),
            amount = BigDecimal(line.amount),
            insurable = line.insurable,
            taxable = line.taxable,
            paid = line.paid,
            explanation = line.explanation?.let(::text),
            legalRef = line.legalRef,
        )

    private fun contribution(value: PayrollContribution): PayContribution =
        PayContribution(
            kind = value.kind,
            name = text(value.name),
            base = BigDecimal(value.base),
            employerPercent = BigDecimal(value.employerPercent),
            employeePercent = BigDecimal(value.employeePercent),
            employer = BigDecimal(value.employer),
            employee = BigDecimal(value.employee),
            explanation = text(value.explanation),
            legalRef = value.legalRef,
        )

    private fun insurable(value: PayrollInsurable): InsurableIncome =
        InsurableIncome(
            pay = BigDecimal(value.pay),
            floorFullMonth = value.floorFullMonth?.let(::BigDecimal),
            floor = BigDecimal(value.floor),
            cap = BigDecimal(value.cap),
            capLeft = BigDecimal(value.capLeft),
            amount = BigDecimal(value.amount),
            reason = value.reason.lowercase(),
            outsideFloor = value.outsideFloor?.let(::BigDecimal) ?: BigDecimal.ZERO,
        )

    private fun tax(value: PayrollTax): IncomeTax =
        IncomeTax(
            taxable = BigDecimal(value.taxable),
            contributions = BigDecimal(value.contributions),
            relief = BigDecimal(value.relief),
            base = BigDecimal(value.base),
            percent = BigDecimal(value.percent),
            amount = BigDecimal(value.amount),
            withheld = BigDecimal(value.withheld),
            explanation = text(value.explanation),
            legalRef = value.legalRef,
        )

    private fun totals(value: PayrollTotals): PayTotals =
        PayTotals(
            gross = BigDecimal(value.gross),
            nonTaxable = BigDecimal(value.nonTaxable),
            employeeContributions = BigDecimal(value.employeeContributions),
            tax = BigDecimal(value.tax),
            deductions = BigDecimal(value.deductions),
            net = BigDecimal(value.net),
            employerContributions = BigDecimal(value.employerContributions),
            employerCost = BigDecimal(value.employerCost),
        )

    private fun finding(value: EngineFinding): PayrollFinding =
        PayrollFinding(
            code = value.code,
            severity = Severity.valueOf(value.severity),
            ref = value.ref,
            field = value.field,
            column = value.column,
            text = text(value.text),
            legalRef = value.legalRef,
        )

    private fun note(note: PayrollNote): EngineNote = EngineNote(note.key, text(note.text))

    private fun text(text: Map<String, String>): BgEn = BgEn(text["bg"].orEmpty(), text["en"].orEmpty())
}
