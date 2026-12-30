package bg.taxfiller.engine.model

import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.annotation.JsonIgnore
import com.fasterxml.jackson.databind.annotation.JsonSerialize
import java.math.BigDecimal

/** What a broken payroll rule means: it must be corrected first, or a person decides. */
enum class PayrollSeverity { BLOCKS_FILING, WARNING }

/**
 * One broken rule (TX11). [code] is the check's id in the tax-law skill (`P01`, `D1-06`) or our own with a dot. Says where, never what:
 * [ref] is the caller's id of the entry, [field] a field of a declaration, [column] a column of declaration 6. No amount and no name.
 */
data class PayrollFinding(
    val code: String,
    val severity: PayrollSeverity,
    val ref: String?,
    val field: String?,
    val column: Int?,
    val text: LocalText,
    val legalRef: String?,
)

/** One amount of pay with how it was made: [days] of the month times [base], or [percent] of [base]. */
data class PayrollLine(
    val kind: String,
    val name: LocalText,
    val days: Int?,
    @get:JsonSerialize(using = MoneySerializer::class) val base: BigDecimal?,
    val percent: String?,
    @get:JsonSerialize(using = MoneySerializer::class) val amount: BigDecimal,
    val insurable: Boolean,
    val taxable: Boolean,
    val paid: Boolean,
    val explanation: LocalText?,
    val legalRef: String?,
)

/** One kind of contribution for both payers; each amount is rounded to the cent on its own, as the law asks. */
data class PayrollContribution(
    val kind: String,
    val name: LocalText,
    @get:JsonSerialize(using = MoneySerializer::class) val base: BigDecimal,
    val employerPercent: String,
    val employeePercent: String,
    @get:JsonSerialize(using = MoneySerializer::class) val employer: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val employee: BigDecimal,
    val explanation: LocalText,
    val legalRef: String?,
)

/** Which limit decided the insurable income. */
enum class PayrollInsurableReason { PAY, FLOOR, CAP, NONE }

/**
 * The insurable income: [pay] without [outsideFloor] is raised to [floor], [outsideFloor] (social expenses) comes on top, and the sum
 * is cut to [capLeft]. [floor] is already for the hours and days of the person.
 */
data class PayrollInsurable(
    @get:JsonSerialize(using = MoneySerializer::class) val pay: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val outsideFloor: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val floorFullMonth: BigDecimal?,
    @get:JsonSerialize(using = MoneySerializer::class) val floor: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val cap: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val capLeft: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val amount: BigDecimal,
    val reason: PayrollInsurableReason,
) {
    /** The least the insurable income may be. */
    @get:JsonIgnore
    val least: BigDecimal get() = (floor + outsideFloor).min(capLeft)
}

/** The tax: [taxable] less [contributions] and [relief] is [base]. [withheld] is 0.00 when the payer does not withhold it. */
data class PayrollTax(
    @get:JsonSerialize(using = MoneySerializer::class) val taxable: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val contributions: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val relief: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val base: BigDecimal,
    val percent: String,
    @get:JsonSerialize(using = MoneySerializer::class) val amount: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val withheld: BigDecimal,
    val explanation: LocalText,
    val legalRef: String?,
)

/** The sums of a month: net = gross + nonTaxable - employeeContributions - tax - deductions. */
data class PayrollTotals(
    @get:JsonSerialize(using = MoneySerializer::class) val gross: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val nonTaxable: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val employeeContributions: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val tax: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val deductions: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val net: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val employerContributions: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val employerCost: BigDecimal,
)

/** The days of the month: [working] by the calendar, [contract] inside the contract, [insured] with contributions. */
data class PayrollDays(
    val working: Int,
    val contract: Int,
    val worked: Int,
    val insured: Int,
)

/** A computed month of one person. [topics] picks the unconfirmed rules that were used. */
data class PayrollComputed(
    val days: PayrollDays,
    val lines: List<PayrollLine>,
    val insurable: PayrollInsurable,
    val contributions: List<PayrollContribution>,
    val tax: PayrollTax,
    val totals: PayrollTotals,
    val findings: List<PayrollFinding>,
    val topics: Set<String>,
) {
    val blocked: Boolean get() = findings.any { it.severity == PayrollSeverity.BLOCKS_FILING }
}

/** Why a payment without an employment contract carries contributions or not. */
enum class CivilInsurance { INSURED, BELOW_MINIMUM_WAGE, SELF_INSURED, CAP_REACHED }

/** A computed payment without an employment contract: [base] is the pay less the statutory [expenses]. [findings]: what a person decides. */
data class CivilContractComputed(
    @get:JsonSerialize(using = MoneySerializer::class) val income: BigDecimal,
    val expensePercent: String,
    @get:JsonSerialize(using = MoneySerializer::class) val expenses: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val base: BigDecimal,
    val insurance: CivilInsurance,
    @get:JsonSerialize(using = MoneySerializer::class) val insurable: BigDecimal,
    val contributions: List<PayrollContribution>,
    val tax: PayrollTax,
    @get:JsonSerialize(using = MoneySerializer::class) val employeeContributions: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val payerContributions: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val paidOut: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val payerCost: BigDecimal,
    val findings: List<PayrollFinding>,
)
