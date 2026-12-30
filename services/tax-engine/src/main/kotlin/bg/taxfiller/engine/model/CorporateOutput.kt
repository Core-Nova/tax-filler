package bg.taxfiller.engine.model

import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.annotation.JsonIgnore
import com.fasterxml.jackson.databind.annotation.JsonSerialize
import java.math.BigDecimal
import java.time.LocalDate

/** The part of the working paper a line stands in. */
enum class CorporateSection { ACCOUNTS, INCREASES, DECREASES, RESULT, TAX, EXPENSE_TAX }

/** Whether a difference comes back in a later year. */
enum class CorporateDifferenceKind { PERMANENT, TEMPORARY, RECALCULATED, LOSS }

/**
 * One line of the working paper: [source] is the figure it starts from, [percent] what was applied, [amount] the result. [formCode] and
 * [formRow] point into the return. [entered]: a person gave the amount. [verify]: the rule or its row is not confirmed.
 */
data class CorporateLine(
    val section: CorporateSection,
    val key: String,
    val ref: String?,
    val formCode: String?,
    val formRow: String?,
    val name: LocalText,
    @get:JsonSerialize(using = MoneySerializer::class) val source: BigDecimal?,
    val percent: String?,
    @get:JsonSerialize(using = MoneySerializer::class) val amount: BigDecimal,
    val entered: Boolean,
    val difference: CorporateDifferenceKind?,
    val explanation: LocalText,
    val legalRef: String?,
    val verify: Boolean,
)

/** An asset after the year. */
data class CorporateAssetYear(
    val ref: String,
    val category: String,
    @get:JsonSerialize(using = MoneySerializer::class) val taxValue: BigDecimal,
    val highestPercent: String,
    val percent: String,
    val months: Int,
    @get:JsonSerialize(using = MoneySerializer::class) val depreciation: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val accumulated: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val left: BigDecimal,
)

/** A loss after the year: [usableUntil] is the last tax year for what is [left]; null when nothing is left or it may not be used. */
data class CorporateLossYear(
    val year: Int,
    val foreign: Boolean,
    @get:JsonSerialize(using = MoneySerializer::class) val open: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val used: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val left: BigDecimal,
    val expired: Boolean,
    val usableUntil: Int?,
)

/** The register of temporary differences: opening + added - reversed = closing. */
data class CorporateDifference(
    val code: String,
    val name: LocalText,
    @get:JsonSerialize(using = MoneySerializer::class) val opening: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val added: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val reversed: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val closing: BigDecimal,
)

/** Interest for a forecast that was too low; [percent] and [amount] are null while the rate is not given. */
data class CorporateForecastInterest(
    @get:JsonSerialize(using = MoneySerializer::class) val base: BigDecimal,
    val from: LocalDate,
    val to: LocalDate,
    val days: Int,
    val percent: String?,
    @get:JsonSerialize(using = MoneySerializer::class) val amount: BigDecimal?,
    val explanation: LocalText,
    val legalRef: String,
)

/** The result of the year in one place. */
data class CorporateSummary(
    @get:JsonSerialize(using = MoneySerializer::class) val accountingResult: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val increases: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val decreases: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val taxResult: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val taxProfit: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val taxLoss: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val lossUsed: BigDecimal,
    val taxPercent: String,
    @get:JsonSerialize(using = MoneySerializer::class) val tax: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val relief: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val annualTax: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val advancesPaid: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val toPay: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val overpaid: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val expenseTax: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val interest: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val totalDue: BigDecimal,
)

/** A computed yearly return. [topics] picks the unconfirmed rules that were used. */
data class CorporateReturnComputed(
    val summary: CorporateSummary,
    val workingPaper: List<CorporateLine>,
    val assets: List<CorporateAssetYear>,
    val losses: List<CorporateLossYear>,
    val differences: List<CorporateDifference>,
    val interest: CorporateForecastInterest?,
    val due: List<RuleDueDate>,
    val findings: List<RuleFinding>,
    @get:JsonIgnore val topics: Set<String>,
) {
    val blocked: Boolean get() = findings.any { it.severity == RuleSeverity.BLOCKS_FILING }
}

/** One instalment. */
data class CorporateInstalment(
    val period: String,
    @get:JsonSerialize(using = MoneySerializer::class) val amount: BigDecimal,
    val due: RuleDueDate,
)

/** The forecast against the year as it now looks; [changeAdvised]: interest would be owed, so file the change until [changeBy]. */
data class CorporateForecastReview(
    @get:JsonSerialize(using = MoneySerializer::class) val expectedProfit: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val expectedTax: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val declared: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val interestBase: BigDecimal,
    val changeAdvised: Boolean,
    val changeBy: RuleDueDate?,
)

/** The advance instalments of a year; [kind] is null when a fact is missing. */
data class CorporateAdvancesComputed(
    val kind: CorporateInstalments?,
    val reason: LocalText?,
    val legalRef: String?,
    val taxPercent: String,
    @get:JsonSerialize(using = MoneySerializer::class) val forecastTax: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val total: BigDecimal,
    val declaration: RuleDueDate?,
    val instalments: List<CorporateInstalment>,
    val review: CorporateForecastReview?,
    val findings: List<RuleFinding>,
    @get:JsonIgnore val topics: Set<String>,
)

/** One payment with its tax. */
data class CorporatePaymentTax(
    val ref: String,
    val kind: String,
    val name: LocalText,
    val period: String,
    @get:JsonSerialize(using = MoneySerializer::class) val amount: BigDecimal,
    val percent: String,
    val treatyApplied: Boolean,
    @get:JsonSerialize(using = MoneySerializer::class) val tax: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val net: BigDecimal,
    val explanation: LocalText,
    val legalRef: String,
)

/** What one quarter brings to declare and pay. */
data class CorporateWithholdingPeriod(
    val period: String,
    @get:JsonSerialize(using = MoneySerializer::class) val tax: BigDecimal,
    val due: List<RuleDueDate>,
)

/** The withholding tax of the payments. [yearly]: what the whole year brings besides, the declaration of treaty relief. */
data class CorporateWithholdingComputed(
    val payments: List<CorporatePaymentTax>,
    val periods: List<CorporateWithholdingPeriod>,
    val yearly: List<RuleDueDate>,
    @get:JsonSerialize(using = MoneySerializer::class) val amount: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val tax: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val net: BigDecimal,
    val findings: List<RuleFinding>,
    @get:JsonIgnore val topics: Set<String>,
) {
    val blocked: Boolean get() = findings.any { it.severity == RuleSeverity.BLOCKS_FILING }
}

/** A year end against the limits: [ownCategory] by its own figures, [category] after the rule of two years in a row. */
data class CorporateSizeYear(
    val year: Int,
    val ownCategory: String,
    val category: String,
)

/** Whether an audit is due for the tax year and which limits were passed. */
data class CorporateAudit(
    val required: Boolean,
    val passed: List<String>,
    val explanation: LocalText,
    val legalRef: String,
)

/** The size category and the audit test of an entity. */
data class CorporateSizeComputed(
    val category: String,
    val name: LocalText,
    val nextYearCategory: String,
    val prepares: LocalText,
    val publishes: LocalText,
    val years: List<CorporateSizeYear>,
    val audit: CorporateAudit,
    val legalRef: String,
    val findings: List<RuleFinding>,
    @get:JsonIgnore val topics: Set<String>,
)
