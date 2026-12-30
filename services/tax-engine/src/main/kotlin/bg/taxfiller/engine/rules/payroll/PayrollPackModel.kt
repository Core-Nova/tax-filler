package bg.taxfiller.engine.rules.payroll

import bg.taxfiller.engine.model.PayrollBirthGroup
import bg.taxfiller.engine.model.PayrollSeverity
import bg.taxfiller.jurisdiction.LocalText
import java.math.BigDecimal
import java.time.LocalDate

/** Whose contribution rates apply. */
enum class PayrollGroup { EMPLOYEE, STATE, CIVIL }

/** The kinds of contribution, each rounded on its own; the last two are owed without pay. */
enum class ContributionKind { SOCIAL, ACCIDENT, TEACHERS, UNIVERSAL, PROFESSIONAL, HEALTH, HEALTH_BENEFIT, HEALTH_UNPAID }

/** How a day not worked is paid by the employer. */
enum class AbsencePay { LEAVE, EMPLOYER_SICK }

/** Who owes health insurance for a day without pay. */
enum class AbsenceHealth { BENEFIT, UNPAID_EMPLOYEE, UNPAID_EMPLOYER }

/** The group of voluntary contributions a deduction belongs to, each with its own free share. */
enum class ReliefGroup { PENSION, HEALTH_LIFE }

/** The account of the tax authority a sum of declaration 6 is paid to. */
enum class PayrollAccount { SOCIAL, PENSION_FUNDS, HEALTH, TAX }

/** What field 18 of declaration 6 holds. */
enum class PaymentDate { LAST_DAY_OF_PAYMENT_MONTH, DAY, LAST_DAY_OF_FIELD_9 }

/** How the engine uses a kind of payment of declaration 6. */
enum class PaymentRole { CIVIL, PAY, LATE_PAY, TAX, ANNUAL_TAX }

/** Amounts of a run of months (`YYYY-MM`, both ends included). */
data class PayrollPeriodDef(
    val from: String,
    val to: String,
    val cap: BigDecimal,
    val selfInsuredMinimum: BigDecimal,
    val minimumWage: BigDecimal,
    val minimumHourlyWage: BigDecimal,
    val foodVoucherTaxFree: BigDecimal,
    val legalRef: String,
)

/** Percentages and limits of the whole year. */
data class PayrollYearRules(
    val taxPercent: BigDecimal,
    val seniorityPercentPerYear: BigDecimal,
    val sickPayPercent: BigDecimal,
    val sickPayDays: Int,
    val unpaidServiceDays: Int,
    val grossChangePercent: BigDecimal,
    val voluntaryReliefPercent: BigDecimal,
    val disabilityFloorPercent: BigDecimal,
    val unpaidHealthBasePercent: BigDecimal,
    val noWithholdingFromMonth: Int,
)

/** The rate of one fund for the people it fits; a part left out fits everyone. */
data class ContributionDef(
    val kind: ContributionKind,
    val fund: String,
    val group: PayrollGroup,
    val from: String? = null,
    val to: String? = null,
    val born: PayrollBirthGroup? = null,
    val categories: List<Int>? = null,
    val insuredKinds: List<String>? = null,
    val employer: BigDecimal,
    val employee: BigDecimal,
    val legalRef: String,
) {
    fun inForce(period: String): Boolean = (from == null || period >= from) && (to == null || period <= to)
}

/** The rate of health insurance for unpaid leave; benefit days take the employer's part of the group's own health rate. */
data class HealthAbsenceDef(
    val unpaidPercent: BigDecimal,
    val legalRef: String,
)

/** Something not confirmed or not checked; [topic] says when it matters, left out always. */
data class PayrollNoteDef(
    val key: String,
    val topic: String? = null,
    val text: LocalText,
)

/** `payroll.yaml`. */
data class PayrollMain(
    val schemaVersion: Int,
    val currency: String,
    val periods: List<PayrollPeriodDef>,
    val rules: PayrollYearRules,
    val accidentGroups: List<PayrollGroup>,
    val contributions: List<ContributionDef>,
    val healthAbsence: HealthAbsenceDef,
    val verify: List<PayrollNoteDef>,
    val notChecked: List<PayrollNoteDef>,
)

/** A column of the table of minimum insurable incomes. */
data class ProfessionGroupDef(
    val group: Int,
    val name: LocalText,
)

/** A row of that table: [floors] or one [single] value by first month; neither means the common values. */
data class FloorRowDef(
    val row: Int,
    val codes: String? = null,
    val name: LocalText,
    val floors: Map<String, List<BigDecimal>>? = null,
    val single: Map<String, BigDecimal>? = null,
)

/** The accident fund rate of a two-digit activity by first month. */
data class AccidentRateDef(
    val code: String,
    val name: LocalText,
    val rates: Map<String, BigDecimal>,
)

/** `payroll-tables.yaml`. */
data class PayrollTables(
    val schemaVersion: Int,
    val legalRef: String,
    val noFloorRow: Int,
    val professionGroups: List<ProfessionGroupDef>,
    val commonFloors: Map<String, List<BigDecimal>>,
    val floors: List<FloorRowDef>,
    val accidentRates: List<AccidentRateDef>,
)

/** A code of field 12 of declaration 1 and what the form asks of it. */
data class InsuredKindDef(
    val code: String,
    val name: LocalText,
    val group: PayrollGroup? = null,
    val floor: Boolean = false,
    val zeroHours: Boolean = false,
    val noWorkedHours: Boolean = false,
    val taxed: Boolean = false,
    val net: Boolean = false,
    val category: Int? = null,
)

/** A kind of extra pay. [outsideFloor]: insurable on top of the minimum insurable income, so it does not help to reach it. */
data class PayItemDef(
    val kind: String,
    val name: LocalText,
    val insurable: Boolean,
    val taxable: Boolean,
    val paid: Boolean,
    val outsideFloor: Boolean = false,
    val legalRef: String? = null,
    val verify: Boolean = false,
)

/** A kind of absence; [field] is where declaration 1 counts its days. */
data class AbsenceDef(
    val kind: String,
    val name: LocalText,
    val field: String? = null,
    val pay: AbsencePay? = null,
    val health: AbsenceHealth? = null,
    val legalRef: String? = null,
)

/** A kind of deduction. */
data class DeductionDef(
    val kind: String,
    val name: LocalText,
    val legalRef: String,
    val consent: Boolean = false,
    val garnishment: Boolean = false,
    val relief: ReliefGroup? = null,
)

/** A kind of income without an employment contract and its statutory expenses. */
data class CivilKindDef(
    val code: String,
    val name: LocalText,
    val expensePercent: BigDecimal,
    val legalRef: String,
)

/** The name and explanation of a computed line. */
data class PayrollLineDef(
    val kind: String,
    val name: LocalText,
    val explanation: LocalText,
    val legalRef: String,
)

/** `payroll-codes.yaml`. */
data class PayrollCodes(
    val schemaVersion: Int,
    val insuredKinds: List<InsuredKindDef>,
    val payItems: List<PayItemDef>,
    val absences: List<AbsenceDef>,
    val deductions: List<DeductionDef>,
    val civilKinds: List<CivilKindDef>,
    val lines: List<PayrollLineDef>,
)

/** A day off besides the weekends. */
data class DayOffDef(
    val date: LocalDate,
    val name: LocalText,
    val substitute: Boolean = false,
    val verify: Boolean = false,
)

/** `payroll-calendar.yaml`. */
data class PayrollCalendarDef(
    val schemaVersion: Int,
    val legalRef: String,
    val daysOff: List<DayOffDef>,
)

/** A field of declaration 1. */
data class Declaration1FieldDef(
    val key: String,
    val name: LocalText,
    val pattern: Regex,
    val required: Boolean = false,
    val deletion: Boolean = false,
    val identity: Boolean = false,
)

/** A sum of declaration 6. */
data class Declaration6FieldDef(
    val field: String,
    val name: LocalText,
    val account: PayrollAccount,
)

/** A code of field 8 of declaration 6. */
data class PaymentKindDef(
    val code: String,
    val name: LocalText,
    val fields: List<String>,
    val date: PaymentDate,
    val role: PaymentRole? = null,
)

/** `payroll-declarations.yaml`. */
data class PayrollDeclarationsDef(
    val schemaVersion: Int,
    val legalRef: String,
    val fileNote: LocalText,
    val personScheme: String,
    val declaration1: List<Declaration1FieldDef>,
    val declaration6: List<Declaration6FieldDef>,
    val paymentKinds: List<PaymentKindDef>,
    val contributionsCorrectionMonths: Int,
)

/** A check with its text. */
data class PayrollRuleDef(
    val code: String,
    val severity: PayrollSeverity,
    val text: LocalText,
    val legalRef: String? = null,
)

/** `payroll-findings.yaml`. */
data class PayrollRulesDef(
    val schemaVersion: Int,
    val rules: List<PayrollRuleDef>,
)
