package bg.taxfiller.accounting.model.payroll

import bg.taxfiller.accounting.model.BgEn
import bg.taxfiller.accounting.model.EngineNote
import bg.taxfiller.accounting.model.Severity
import java.math.BigDecimal
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.YearMonth

/** An amount of one kind: a bonus, or something kept from the net pay (then [consent] says that the worker agreed in writing). */
data class KindAmount(
    val kind: String,
    val amount: BigDecimal,
    val consent: Boolean = false,
)

/** Working days not worked, of one leave or sick note. */
data class AbsenceDays(
    val kind: String,
    val days: Int,
    val continuation: Boolean = false,
    val insuredElsewhere: Boolean = false,
    val dailyPay: BigDecimal? = null,
)

/** What a month is compared with; a part left out is not checked. */
data class PayComparison(
    val previousGross: BigDecimal? = null,
    val changeExplained: Boolean = false,
    val garnishmentLimit: BigDecimal? = null,
    val leaveBalance: Int? = null,
    val unpaidDaysBefore: Int = 0,
)

/** One person, one employment contract, one month, as tax-engine takes it: no name and no identifier. */
data class PayRequest(
    val month: YearMonth,
    val birthGroup: String,
    val terms: ContractTerms,
    val startedOn: LocalDate,
    val endedOn: LocalDate?,
    val main: Boolean,
    val seniorityYears: Int?,
    val items: List<KindAmount>,
    val absences: List<AbsenceDays>,
    val deductions: List<KindAmount>,
    val daysWorked: Int?,
    val earlierInsurable: BigDecimal,
    val reducedCapacity: Boolean,
    val comparison: PayComparison,
)

/** One payment without an employment contract, as tax-engine takes it. */
data class CivilRequest(
    val month: YearMonth,
    val kind: String,
    val amount: BigDecimal,
    val birthGroup: String,
    val insuredElsewhere: Boolean,
    val pensioner: Boolean,
    val pensionByChoice: Boolean,
    val selfInsured: Boolean,
    val withholdInFourthQuarter: Boolean,
    val earlierInsurable: BigDecimal,
    val reducedCapacity: Boolean = false,
)

/** The insured person as declaration 1 names them (personal data: never logged, never in an event). */
data class DeclaredPerson(
    val identifier: String,
    val identifierKind: String,
    val lastName: String,
    val initials: String,
) {
    override fun toString(): String = "DeclaredPerson"
}

/** What only declaration 1 asks for: hours, averaged working time and the dates of the employment register. */
data class DeclarationFacts(
    val personActivity: String? = null,
    val averagingMonths: Int? = null,
    val averagingOrder: Int? = null,
    val hoursWorked: Int? = null,
    val overtimeHours: Int? = null,
    val civilDays: Int? = null,
    val registerStartedOn: LocalDate? = null,
    val registerEndedOn: LocalDate? = null,
)

/** One declaration 1: exactly one of [pay] and [civil]. [correction] is field 1, [accepted] what the tax authority has. */
data class DeclarationEntry(
    val ref: String,
    val person: DeclaredPerson,
    val pay: PayRequest? = null,
    val civil: CivilRequest? = null,
    val facts: DeclarationFacts = DeclarationFacts(),
    val correction: String? = null,
    val accepted: Map<String, String>? = null,
)

/** The tax withheld by the day of the final payment, by month of payment. */
data class TaxPaid(
    val month: YearMonth,
    val withheld: BigDecimal,
    val advance: BigDecimal? = null,
)

/** What a person enters for a month as a whole, for declaration 6. */
data class RunFigures(
    /** The month the pay was paid in; the same month when left out. */
    val paidIn: YearMonth? = null,
    val notAccrued: Boolean = false,
    val taxPaid: List<TaxPaid> = emptyList(),
)

data class DeclarationsRequest(
    val month: YearMonth,
    val employerId: String,
    val guaranteeFund: Boolean,
    val entries: List<DeclarationEntry>,
    /** Every ground of the month, so that none is left out; null for a correction, which holds only some of them. */
    val activeContracts: List<String>?,
    val figures: RunFigures,
)

/** The rule pack an answer was computed with. */
data class PackInfo(
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
)

data class PayDays(
    val working: Int,
    val contract: Int,
    val worked: Int,
    val insured: Int,
)

/** One amount of pay with how it was made. */
data class PayLine(
    val kind: String,
    val name: BgEn,
    val days: Int?,
    val base: BigDecimal?,
    val percent: BigDecimal?,
    val amount: BigDecimal,
    val insurable: Boolean,
    val taxable: Boolean,
    val paid: Boolean,
    val explanation: BgEn?,
    val legalRef: String?,
)

data class PayContribution(
    val kind: String,
    val name: BgEn,
    val base: BigDecimal,
    val employerPercent: BigDecimal,
    val employeePercent: BigDecimal,
    val employer: BigDecimal,
    val employee: BigDecimal,
    val explanation: BgEn,
    val legalRef: String?,
)

data class InsurableIncome(
    val pay: BigDecimal,
    val floorFullMonth: BigDecimal?,
    val floor: BigDecimal,
    val cap: BigDecimal,
    val capLeft: BigDecimal,
    val amount: BigDecimal,
    val reason: String,
    /** The part of [pay] that comes on top of the minimum: social expenses. */
    val outsideFloor: BigDecimal = BigDecimal.ZERO,
)

data class IncomeTax(
    val taxable: BigDecimal,
    val contributions: BigDecimal,
    val relief: BigDecimal,
    val base: BigDecimal,
    val percent: BigDecimal,
    val amount: BigDecimal,
    val withheld: BigDecimal,
    val explanation: BgEn,
    val legalRef: String?,
)

data class PayTotals(
    val gross: BigDecimal,
    val nonTaxable: BigDecimal,
    val employeeContributions: BigDecimal,
    val tax: BigDecimal,
    val deductions: BigDecimal,
    val net: BigDecimal,
    val employerContributions: BigDecimal,
    val employerCost: BigDecimal,
)

/** One rule the month breaks; [ref] is the contract or payment. Never a name, an identifier or an amount. */
data class PayrollFinding(
    val code: String,
    val severity: Severity,
    val ref: String?,
    val field: String?,
    val column: Int?,
    val text: BgEn,
    val legalRef: String?,
)

/** From gross to net for one contract. */
data class ComputedPay(
    val pack: PackInfo,
    val blocked: Boolean,
    val days: PayDays,
    val lines: List<PayLine>,
    val insurable: InsurableIncome,
    val contributions: List<PayContribution>,
    val tax: IncomeTax,
    val totals: PayTotals,
    val findings: List<PayrollFinding>,
    val verify: List<EngineNote>,
    val notChecked: List<EngineNote>,
)

/** A payment under a civil contract: `base` is the income less the statutory expenses. */
data class ComputedCivil(
    val pack: PackInfo,
    val income: BigDecimal,
    val expensePercent: BigDecimal,
    val expenses: BigDecimal,
    val base: BigDecimal,
    val insurance: String,
    val insurable: BigDecimal,
    val contributions: List<PayContribution>,
    val tax: IncomeTax,
    val employeeContributions: BigDecimal,
    val payerContributions: BigDecimal,
    val paidOut: BigDecimal,
    val payerCost: BigDecimal,
    val verify: List<EngineNote>,
    val notChecked: List<EngineNote>,
    val findings: List<PayrollFinding> = emptyList(),
)

/** The fields of one declaration 1 by number. */
data class Declaration1(
    val ref: String,
    val fields: Map<String, String>,
)

/** One column of declaration 6; amounts by field number. */
data class Declaration6(
    val paymentKind: String,
    val period: String,
    val amounts: Map<String, BigDecimal>,
    val date: LocalDate,
    val correction: String?,
)

/** What one account of the tax authority is owed. The product never starts a payment. */
data class AccountSum(
    val account: String,
    val amount: BigDecimal,
)

/** Declarations 1 and 6 as data. [fileAvailable] is tax-engine's word: false while the format of the file is not known. */
data class ComputedDeclarations(
    val pack: PackInfo,
    val blocked: Boolean,
    val declaration1: List<Declaration1>,
    val declaration6: List<Declaration6>,
    val accounts: List<AccountSum>,
    val fileAvailable: Boolean,
    val fileNote: BgEn,
    val findings: List<PayrollFinding>,
    val verify: List<EngineNote>,
    val notChecked: List<EngineNote>,
)

/** The working days of a year as the rule pack has them. */
data class WorkCalendar(
    private val daysOff: Set<LocalDate>,
) {
    fun works(day: LocalDate): Boolean = day.dayOfWeek !in WEEKEND && day !in daysOff

    fun working(days: DayRange): List<LocalDate> = days.days().filter(::works)

    private companion object {
        val WEEKEND = setOf(DayOfWeek.SATURDAY, DayOfWeek.SUNDAY)
    }
}

/**
 * tax-engine's payroll rules, asked with the caller's token and never remembered. Throws `EngineUnavailableException`
 * when it does not answer and `EngineRefusedException` with its code when it does not take the request.
 */
interface PayrollEngine {
    fun calendar(year: Int): WorkCalendar

    fun compute(request: PayRequest): ComputedPay

    fun computeCivil(request: CivilRequest): ComputedCivil

    fun declarations(request: DeclarationsRequest): ComputedDeclarations
}
