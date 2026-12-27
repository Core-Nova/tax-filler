package bg.taxfiller.engine.model

import com.fasterxml.jackson.databind.annotation.JsonDeserialize
import com.fasterxml.jackson.databind.annotation.JsonSerialize
import java.math.BigDecimal
import java.time.LocalDate

/** Who employs: the liable person of both declarations. [guaranteeFund]: the fund for claims of workers covers it (field 29). */
data class PayrollEmployer(
    val identifier: String,
    val guaranteeFund: Boolean = false,
) {
    override fun toString(): String = "PayrollEmployer"
}

/** The insured person as declaration 1 names them (personal data: never logged, [toString] says nothing). */
data class PayrollPerson(
    val identifier: String,
    val identifierCode: String,
    val lastName: String,
    val initials: String,
) {
    override fun toString(): String = "PayrollPerson"
}

/** Averaged working time: [months] in the period and which of them ([order]) this month is. */
data class PayrollAveraging(
    val months: Int,
    val order: Int,
)

/** Start and end of the contract as the employment register has them. */
data class PayrollRegister(
    val startedOn: LocalDate? = null,
    val endedOn: LocalDate? = null,
)

/**
 * One declaration 1: a person, one ground, one month (TX11). Exactly one of [payroll] and [civil] gives the facts. [row] replaces the
 * built fields with those of another program, which are then checked against the same facts. [accepted]: the fields the tax
 * authority has, for a correction (`К`) or deletion (`З`) in [correction]. [latePaidOn]: additional income paid later.
 */
data class PayrollEntry(
    val ref: String,
    val person: PayrollPerson,
    val payroll: PayrollInput? = null,
    val civil: CivilContractInput? = null,
    val correction: String? = null,
    val accepted: Map<String, String>? = null,
    val row: Map<String, String>? = null,
    val personActivity: String? = null,
    val averaging: PayrollAveraging? = null,
    val hoursWorked: Int? = null,
    val overtimeHours: Int? = null,
    val civilDays: Int? = null,
    val latePaidOn: LocalDate? = null,
    val register: PayrollRegister? = null,
) {
    override fun toString(): String = "PayrollEntry(ref=$ref)"
}

/** Tax withheld by the date of the final payment in [month] (`YYYY-MM`), and tax on part payments. */
data class PayrollTaxPaid(
    val month: String,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val withheld: BigDecimal,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val advance: BigDecimal = Amounts.NONE,
)

/**
 * A column of declaration 6: [paymentKind] (field 8), [period] (field 9, `YYYY-MM`), [amounts] by field 10 to 17 and [date] (field 18).
 * [correction] `К` only lowers; [accepted] are then the amounts filed before.
 */
data class Declaration6Column(
    val paymentKind: String,
    val period: String,
    @param:JsonDeserialize(contentUsing = DecimalTextDeserializer::class)
    @get:JsonSerialize(contentUsing = MoneySerializer::class)
    val amounts: Map<String, BigDecimal>,
    val date: LocalDate,
    val correction: String? = null,
    @param:JsonDeserialize(contentUsing = DecimalTextDeserializer::class)
    @get:JsonSerialize(contentUsing = MoneySerializer::class)
    val accepted: Map<String, BigDecimal>? = null,
)

/** A payment order to the tax authority: the [account] by the pack's name, the liable person's identifier on it. Never an IBAN. */
data class PayrollPaymentOrder(
    val account: String,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val amount: BigDecimal,
    val identifier: String,
) {
    override fun toString(): String = "PayrollPaymentOrder(account=$account)"
}

/** The totals row of the client's payroll sheet, for check P13. */
data class PayrollSheetTotals(
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val gross: BigDecimal,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val employeeContributions: BigDecimal,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val tax: BigDecimal,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val net: BigDecimal,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val employerContributions: BigDecimal,
)

/**
 * The declarations of an employer for one month (TX11). [paidIn]: the month the pay was accrued or paid, the same month when left out;
 * [notAccrued]: it was not accrued yet. [declaration6]: columns of another program to check instead of the built ones.
 */
data class PayrollDeclarationsInput(
    val period: String,
    val employer: PayrollEmployer,
    val entries: List<PayrollEntry>,
    val activeContracts: List<String>? = null,
    val paidIn: String? = null,
    val notAccrued: Boolean = false,
    val taxPaid: List<PayrollTaxPaid>? = null,
    val sheet: PayrollSheetTotals? = null,
    val declaration6: List<Declaration6Column>? = null,
    val filedOn: LocalDate? = null,
    val paymentOrders: List<PayrollPaymentOrder>? = null,
) {
    override fun toString(): String = "PayrollDeclarationsInput(period=$period, entries=${entries.size})"
}

/** The fields of one declaration 1 by number, in the order of the form; an empty field is left out. */
data class Declaration1Row(
    val ref: String,
    val fields: Map<String, String>,
) {
    override fun toString(): String = "Declaration1Row(ref=$ref)"
}

/** What is owed to one account of the tax authority. */
data class PayrollAccountSum(
    val account: String,
    @get:JsonSerialize(using = MoneySerializer::class) val amount: BigDecimal,
)

/** Both declarations of a month with their findings. */
data class PayrollDeclarationsComputed(
    val declaration1: List<Declaration1Row>,
    val declaration6: List<Declaration6Column>,
    val accounts: List<PayrollAccountSum>,
    val findings: List<PayrollFinding>,
    val topics: Set<String>,
) {
    val blocked: Boolean get() = findings.any { it.severity == PayrollSeverity.BLOCKS_FILING }
}
