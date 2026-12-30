package bg.taxfiller.engine.rules.corporate

import bg.taxfiller.engine.model.CorporateDifferenceKind
import bg.taxfiller.engine.model.CorporateDirection
import bg.taxfiller.engine.model.CorporateInstalments
import bg.taxfiller.engine.model.CorporateSection
import bg.taxfiller.engine.rules.NoteDef
import bg.taxfiller.engine.rules.RuleDef
import bg.taxfiller.jurisdiction.LocalText
import java.math.BigDecimal
import java.time.LocalDate

/** Who is taxed: the rate, the return it files and the rules of `deadlines.yaml` that say until when. */
data class CorporateEntityDef(
    val kind: String,
    val name: LocalText,
    val taxPercent: BigDecimal,
    val returnForm: String,
    val deadlines: List<String>,
    val legalRef: String,
)

/** How long and how much of a loss may be used. */
data class CorporateLossTerms(
    val years: Int,
    val capPercent: BigDecimal,
    val legalRef: String,
)

/** The terms of this year and, when they change, those for what is [left] after it. */
data class CorporateLossRules(
    val thisYear: CorporateLossTerms,
    val left: CorporateLossTerms,
)

/** A kind of recipient; without [capPercent] a donation to it is never recognised. */
data class CorporateDonationDef(
    val kind: String,
    val name: LocalText,
    val capPercent: BigDecimal? = null,
    val legalRef: String,
)

/** Donations: a limit for each kind and [totalCapPercent] for all, both of the accounting profit. */
data class CorporateDonationRules(
    val totalCapPercent: BigDecimal,
    val kinds: List<CorporateDonationDef>,
)

/** Thin capitalisation, and the net cost above which the other interest limit needs a person. */
data class CorporateInterestRules(
    val resultPercent: BigDecimal,
    val debtToEquity: BigDecimal,
    val limitNetCost: BigDecimal,
)

/** A fixed line of the working paper. */
data class CorporateLineDef(
    val key: String,
    val section: CorporateSection,
    val formCode: String? = null,
    val formRow: String? = null,
    val name: LocalText,
    val explanation: LocalText,
    val legalRef: String? = null,
    val verify: Boolean = false,
)

/** `corporate.yaml`. */
data class CorporateMain(
    val schemaVersion: Int,
    val taxYear: Int,
    val currency: String,
    val entityKinds: List<CorporateEntityDef>,
    val losses: CorporateLossRules,
    val donations: CorporateDonationRules,
    val interest: CorporateInterestRules,
    val lines: List<CorporateLineDef>,
    val fileNote: LocalText,
    val verify: List<NoteDef>,
    val notChecked: List<NoteDef>,
)

/** A tax adjustment. [enter]: the directions a person may enter; the others are computed. */
data class CorporateAdjustmentDef(
    val code: String,
    val name: LocalText,
    val kind: CorporateDifferenceKind,
    val enter: List<CorporateDirection> = emptyList(),
    val rowIncrease: String? = null,
    val rowDecrease: String? = null,
    val explanation: LocalText,
    val legalRef: String,
    val verify: Boolean = false,
)

/** `corporate-adjustments.yaml`. */
data class CorporateAdjustmentsDef(
    val schemaVersion: Int,
    val adjustments: List<CorporateAdjustmentDef>,
)

/** A higher rate for some assets of a category, for those acquired from [acquiredFrom] on. */
data class CorporateAssetOption(
    val option: String,
    val name: LocalText,
    val percent: BigDecimal,
    val acquiredFrom: LocalDate? = null,
)

/** A category of assets: its highest yearly rate, or 100 divided by the years of use but not fewer than [minYears]. */
data class CorporateAssetCategory(
    val category: String,
    val name: LocalText,
    val percent: BigDecimal? = null,
    val minYears: Int? = null,
    val options: List<CorporateAssetOption> = emptyList(),
)

/** `corporate-assets.yaml`. [threshold]: below it a purchase may be an expense at once. */
data class CorporateAssetsDef(
    val schemaVersion: Int,
    val legalRef: String,
    val threshold: BigDecimal,
    val categories: List<CorporateAssetCategory>,
)

/** Net sales above [netSalesAbove] bring [kind], in the periods of [deadlines]. */
data class CorporateInstalmentDef(
    val kind: CorporateInstalments,
    val name: LocalText,
    val netSalesAbove: BigDecimal,
    val parts: Int,
    val deadlines: List<String> = emptyList(),
    val underForecast: CorporateUnderForecast? = null,
    val legalRef: String,
)

/** The base of the interest: [taxPercent] of the yearly tax less [declaredPercent] of the declared instalments. */
data class CorporateUnderForecast(
    val taxPercent: BigDecimal,
    val declaredPercent: BigDecimal,
)

/** The run of days that bears interest, both `MM-DD` ends included, and the days of a year of interest. */
data class CorporateForecastInterestRules(
    val from: String,
    val to: String,
    val daysInYear: Int,
    val explanation: LocalText,
    val legalRef: String,
)

/** `corporate-advances.yaml`. */
data class CorporateAdvancesDef(
    val schemaVersion: Int,
    val instalments: List<CorporateInstalmentDef>,
    val newCompanyYears: Int,
    val newCompany: LocalText,
    val voluntary: LocalText,
    val newCompanyLegalRef: String,
    val declaration: String,
    val change: String,
    val interest: CorporateForecastInterestRules,
)

/** Social expenses in kind: free up to [freePerPersonMonth], for [needsNoDebts] only without enforceable public debts. */
data class CorporateSocialDef(
    val kind: String,
    val name: LocalText,
    val freePerPersonMonth: BigDecimal? = null,
    val needsNoDebts: Boolean = false,
    val explanation: LocalText,
    val legalRef: String,
)

/** An asset used privately: the flat share when the act gives one, and whether private use may be measured in units. */
data class CorporateUseDef(
    val kind: String,
    val name: LocalText,
    val flatPercent: BigDecimal? = null,
    val units: Boolean = false,
    val explanation: LocalText,
    val legalRef: String,
)

/** The rate of one kind of expense tax. */
data class CorporateExpenseRate(
    val percent: BigDecimal,
    val legalRef: String,
)

/** `corporate-expense-tax.yaml`. */
data class CorporateExpenseTaxDef(
    val schemaVersion: Int,
    val deadline: String,
    val representative: CorporateExpenseRate,
    val social: CorporateExpenseRate,
    val personalUse: CorporateExpenseRate,
    val representativeName: LocalText,
    val representativeExplanation: LocalText,
    val socialKinds: List<CorporateSocialDef>,
    val useKinds: List<CorporateUseDef>,
)

/** A kind of payment under the withholding tax. [conditions]: the caller chose a kind that has conditions of its own. */
data class CorporatePaymentDef(
    val kind: String,
    val name: LocalText,
    val percent: BigDecimal,
    val dividend: Boolean = false,
    val treaty: Boolean = false,
    val conditions: Boolean = false,
    val deadlines: List<String> = emptyList(),
    val explanation: LocalText,
    val legalRef: String,
)

/**
 * `corporate-withholding.yaml`. [treatyRequestAbove]: above this yearly sum the treaty needs a request to the tax authority.
 * [treatyDeadlines]: yearly rules of `deadlines.yaml` for a treaty applied without one.
 */
data class CorporateWithholdingDef(
    val schemaVersion: Int,
    val treatyRequestAbove: BigDecimal,
    val treatyExplanation: LocalText,
    val treatyLegalRef: String,
    val treatyDeadlines: List<String> = emptyList(),
    val payments: List<CorporatePaymentDef>,
)

/** A size category with its limits; the last one has none. */
data class CorporateSizeDef(
    val category: String,
    val name: LocalText,
    val limits: CorporateLimits? = null,
    val auditAlways: Boolean = false,
    val prepares: LocalText,
    val publishes: LocalText,
)

/** Limits of a year end; [passes] of them must be passed for the test to say yes. */
data class CorporateLimits(
    val assets: BigDecimal,
    val netSales: BigDecimal,
    val staff: Int? = null,
    val financing: BigDecimal? = null,
    val passes: Int,
)

/** A sole trader without an audit publishes less, and with sales up to [netSales] prepares less too. */
data class CorporateSimplified(
    val entityKind: String,
    val netSales: BigDecimal,
    val prepares: LocalText,
    val publishes: LocalText,
)

/** The audit test: [small] for the category with that name, [publicBenefit] for associations. */
data class CorporateAuditDef(
    val category: String,
    val small: CorporateLimits,
    val publicBenefitKind: String,
    val publicBenefit: CorporateLimits,
    val requiredText: LocalText,
    val notRequiredText: LocalText,
    val legalRef: String,
)

/** `corporate-size.yaml`. */
data class CorporateSizesDef(
    val schemaVersion: Int,
    val legalRef: String,
    val sizes: List<CorporateSizeDef>,
    val simplified: CorporateSimplified,
    val audit: CorporateAuditDef,
)

/** `corporate-findings.yaml`. */
data class CorporateRulesDef(
    val schemaVersion: Int,
    val rules: List<RuleDef>,
)
