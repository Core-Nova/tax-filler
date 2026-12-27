package bg.taxfiller.accounting

import bg.taxfiller.accounting.FakeVatEngine.Companion.TEXT
import bg.taxfiller.accounting.model.Severity
import bg.taxfiller.accounting.model.payroll.AccountSum
import bg.taxfiller.accounting.model.payroll.CivilRequest
import bg.taxfiller.accounting.model.payroll.ComputedCivil
import bg.taxfiller.accounting.model.payroll.ComputedDeclarations
import bg.taxfiller.accounting.model.payroll.ComputedPay
import bg.taxfiller.accounting.model.payroll.DayRange
import bg.taxfiller.accounting.model.payroll.Declaration1
import bg.taxfiller.accounting.model.payroll.Declaration6
import bg.taxfiller.accounting.model.payroll.DeclarationEntry
import bg.taxfiller.accounting.model.payroll.DeclarationsRequest
import bg.taxfiller.accounting.model.payroll.IncomeTax
import bg.taxfiller.accounting.model.payroll.InsurableIncome
import bg.taxfiller.accounting.model.payroll.PackInfo
import bg.taxfiller.accounting.model.payroll.PayDays
import bg.taxfiller.accounting.model.payroll.PayLine
import bg.taxfiller.accounting.model.payroll.PayRequest
import bg.taxfiller.accounting.model.payroll.PayTotals
import bg.taxfiller.accounting.model.payroll.PayrollEngine
import bg.taxfiller.accounting.model.payroll.PayrollFinding
import bg.taxfiller.accounting.model.payroll.WorkCalendar
import java.math.BigDecimal
import java.math.RoundingMode

/**
 * Stands in for tax-engine's payroll rules with made-up ones: every weekday works, the pay follows the days worked, one
 * contribution of 10 percent up to a cap of 4000, no tax. A contract of kind [BLOCKED_KIND] blocks the month.
 */
class FakePayrollEngine : PayrollEngine {
    @Volatile var failWith: RuntimeException? = null

    /** What is owed per account, when a test needs sums that agree with the payslips. */
    @Volatile var accounts: List<AccountSum>? = null

    @Volatile var beforeAnswer: () -> Unit = {}

    @Volatile var checksum: String = CHECKSUM

    /** Everything it was asked, oldest first. */
    val pays = mutableListOf<PayRequest>()
    val civils = mutableListOf<CivilRequest>()
    val declared = mutableListOf<DeclarationsRequest>()

    fun reset() {
        failWith = null
        accounts = null
        beforeAnswer = {}
        checksum = CHECKSUM
        pays.clear()
        civils.clear()
        declared.clear()
    }

    private fun pack(sum: String = checksum) = PackInfo("EUR", "2026.1", sum)

    override fun calendar(year: Int): WorkCalendar {
        failWith?.let { throw it }
        return WorkCalendar(emptySet())
    }

    override fun compute(request: PayRequest): ComputedPay {
        failWith?.let { throw it }
        pays += request
        beforeAnswer()
        val calendar = WorkCalendar(emptySet())
        val month = calendar.working(DayRange(request.month.atDay(1), request.month.atEndOfMonth())).size
        val contract = calendar.working(DayRange.of(request.startedOn, request.endedOn, request.month)!!).size
        val worked = request.daysWorked ?: (contract - request.absences.sumOf { it.days })
        val basic = (request.terms.basicPay * BigDecimal(worked)).divide(BigDecimal(month), 2, RoundingMode.HALF_UP)
        val gross = basic + request.items.sumOf { it.amount }
        val insurable = gross.min((CAP - request.earlierInsurable).max(ZERO))
        val own = tenth(insurable)
        val kept = request.deductions.sumOf { it.amount }
        val blocked = request.terms.insuredKind == BLOCKED_KIND
        return ComputedPay(
            pack = pack(CHECKSUM),
            blocked = blocked,
            days = PayDays(month, contract, worked, worked),
            lines = listOf(PayLine("BASIC", TEXT, worked, request.terms.basicPay, null, basic, true, true, true, null, null)),
            insurable = InsurableIncome(gross, null, ZERO, CAP, CAP - request.earlierInsurable, insurable, "pay"),
            contributions = emptyList(),
            tax = NO_TAX,
            totals = PayTotals(gross, ZERO, own, ZERO, kept, gross - own - kept, own, gross + own),
            findings =
                if (blocked) {
                    listOf(
                        PayrollFinding(BLOCKING_CODE, Severity.BLOCKS_FILING, null, null, null, TEXT, null),
                    )
                } else {
                    emptyList()
                },
            verify = emptyList(),
            notChecked = emptyList(),
        )
    }

    override fun computeCivil(request: CivilRequest): ComputedCivil {
        failWith?.let { throw it }
        civils += request
        val insurable = if (request.insuredElsewhere) request.amount.min((CAP - request.earlierInsurable).max(ZERO)) else ZERO
        val own = tenth(insurable)
        return ComputedCivil(
            pack = pack(CHECKSUM),
            income = request.amount,
            expensePercent = ZERO,
            expenses = ZERO,
            base = request.amount,
            insurance = "full",
            insurable = insurable,
            contributions = emptyList(),
            tax = NO_TAX,
            employeeContributions = own,
            payerContributions = own,
            paidOut = request.amount - own,
            payerCost = request.amount + own,
            verify = emptyList(),
            notChecked = emptyList(),
        )
    }

    override fun declarations(request: DeclarationsRequest): ComputedDeclarations {
        failWith?.let { throw it }
        declared += request
        val rows = request.entries.map(::row)
        val total = rows.sumOf { BigDecimal(it.fields["21"] ?: "0.00") }
        return ComputedDeclarations(
            pack = pack(),
            blocked = false,
            declaration1 = rows,
            declaration6 = listOf(Declaration6("5", request.month.toString(), mapOf("10" to total), request.month.atEndOfMonth(), null)),
            accounts = accounts ?: listOf(AccountSum("social", total)),
            fileAvailable = false,
            fileNote = TEXT,
            findings = emptyList(),
            verify = emptyList(),
            notChecked = emptyList(),
        )
    }

    private fun row(entry: DeclarationEntry): Declaration1 {
        val names = mapOf("5" to entry.person.identifier, "6" to entry.person.lastName, "7" to entry.person.initials)
        val income = entry.pay?.let { compute(it).insurable.amount } ?: computeCivil(entry.civil!!).insurable
        val kind = entry.pay?.terms?.insuredKind ?: "14"
        val body = if (entry.correction == "З") emptyMap() else mapOf("21" to income.toPlainString())
        return Declaration1(entry.ref, entry.correction?.let { mapOf("1" to it) }.orEmpty() + names + ("12" to kind) + body)
    }

    private fun tenth(amount: BigDecimal) = amount.divide(BigDecimal.TEN, 2, RoundingMode.HALF_UP)

    companion object {
        const val BLOCKED_KIND = "99"
        const val BLOCKING_CODE = "payroll.kind_not_supported"
        const val CHECKSUM = "payroll-checksum"
        val ZERO: BigDecimal = BigDecimal("0.00")
        val CAP: BigDecimal = BigDecimal("4000.00")
        val NO_TAX = IncomeTax(ZERO, ZERO, ZERO, ZERO, ZERO, ZERO, ZERO, TEXT, null)
    }
}
