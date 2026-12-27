package bg.taxfiller.engine.dto

import bg.taxfiller.engine.model.CivilContractComputed
import bg.taxfiller.engine.model.Declaration1Row
import bg.taxfiller.engine.model.Declaration6Column
import bg.taxfiller.engine.model.MoneySerializer
import bg.taxfiller.engine.model.PackNote
import bg.taxfiller.engine.model.PayrollAccountSum
import bg.taxfiller.engine.model.PayrollContribution
import bg.taxfiller.engine.model.PayrollDays
import bg.taxfiller.engine.model.PayrollFinding
import bg.taxfiller.engine.model.PayrollInsurable
import bg.taxfiller.engine.model.PayrollLine
import bg.taxfiller.engine.model.PayrollSeverity
import bg.taxfiller.engine.model.PayrollTax
import bg.taxfiller.engine.model.PayrollTotals
import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.databind.annotation.JsonSerialize
import java.math.BigDecimal
import java.time.LocalDate

/** A person's month as computed (`POST .../payroll/compute`, TX11). */
data class PayrollResponse(
    val period: String,
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val blocked: Boolean,
    val days: PayrollDays,
    val lines: List<PayrollLine>,
    val insurable: PayrollInsurable,
    val contributions: List<PayrollContribution>,
    val tax: PayrollTax,
    val totals: PayrollTotals,
    val findings: List<PayrollFinding>,
    val verify: List<PackNote>,
    val notChecked: List<PackNote>,
)

/** A payment without an employment contract as computed (TX11). */
data class CivilContractResponse(
    val period: String,
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val result: CivilContractComputed,
    val verify: List<PackNote>,
    val notChecked: List<PackNote>,
)

/** Declarations 1 and 6 as data (TX11). [fileAvailable] is always false and [fileNote] says why, for the person to read. */
data class PayrollDeclarationsResponse(
    val period: String,
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val blocked: Boolean,
    val declaration1: List<Declaration1Row>,
    val declaration6: List<Declaration6Column>,
    val accounts: List<PayrollAccountSum>,
    val fileAvailable: Boolean,
    val fileNote: LocalText,
    val findings: List<PayrollFinding>,
    val verify: List<PackNote>,
    val notChecked: List<PackNote>,
)

/** The amounts of a run of months. */
data class PayrollPeriodItem(
    val from: String,
    val to: String,
    @get:JsonSerialize(using = MoneySerializer::class) val cap: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val selfInsuredMinimum: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val minimumWage: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val minimumHourlyWage: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val foodVoucherTaxFree: BigDecimal,
    val legalRef: String,
)

/** A month of the working calendar. */
data class PayrollMonthItem(
    val month: String,
    val workingDays: Int,
)

/** A day off besides the weekends. */
data class PayrollDayOffItem(
    val date: LocalDate,
    val name: LocalText,
    val substitute: Boolean,
    val verify: Boolean,
)

/** One fund's rate, by payer. */
data class PayrollRateItem(
    val kind: String,
    val fund: String,
    val group: String,
    val from: String?,
    val to: String?,
    val birthGroup: String?,
    val categories: List<Int>?,
    val insuredKinds: List<String>?,
    val employerPercent: String,
    val employeePercent: String,
    val legalRef: String,
)

/** A kind of insured; [computed] is false when this pack has no rates for it. */
data class PayrollInsuredKindItem(
    val code: String,
    val name: LocalText,
    val computed: Boolean,
    val floor: Boolean,
    val category: Int?,
)

/** A row of the minimum insurable incomes; the values of groups 1 to 9 by first month, null where the table has none. */
data class PayrollFloorItem(
    val row: Int,
    val codes: String?,
    val name: LocalText,
    val values: Map<String, List<String?>>,
)

/** An activity with its accident fund rate by first month. */
data class PayrollActivityItem(
    val code: String,
    val name: LocalText,
    val percents: Map<String, String>,
)

/** A code with a name: pay items, absences, deductions, kinds of civil income, profession groups, kinds of payment. */
data class PayrollCodeItem(
    val code: String,
    val name: LocalText,
    val legalRef: String?,
    val verify: Boolean,
)

/** A field of a declaration. */
data class PayrollFieldItem(
    val field: String,
    val name: LocalText,
)

/** A check of the pack. */
data class PayrollRuleItem(
    val code: String,
    val severity: PayrollSeverity,
    val text: LocalText,
    val legalRef: String?,
)

/** Everything a payroll screen draws (`GET .../payroll/layout`, TX11). */
data class PayrollLayoutResponse(
    val taxYear: Int,
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val periods: List<PayrollPeriodItem>,
    val months: List<PayrollMonthItem>,
    val daysOff: List<PayrollDayOffItem>,
    val rates: List<PayrollRateItem>,
    val insuredKinds: List<PayrollInsuredKindItem>,
    val professionGroups: List<PayrollCodeItem>,
    val floors: List<PayrollFloorItem>,
    val activities: List<PayrollActivityItem>,
    val payItems: List<PayrollCodeItem>,
    val absences: List<PayrollCodeItem>,
    val deductions: List<PayrollCodeItem>,
    val civilKinds: List<PayrollCodeItem>,
    val declaration1: List<PayrollFieldItem>,
    val declaration6: List<PayrollFieldItem>,
    val paymentKinds: List<PayrollCodeItem>,
    val rules: List<PayrollRuleItem>,
    val fileNote: LocalText,
    val verify: List<PackNote>,
    val notChecked: List<PackNote>,
)
