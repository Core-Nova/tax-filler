package bg.taxfiller.accounting.model.corporate

import bg.taxfiller.accounting.model.BgEn
import bg.taxfiller.accounting.model.EngineNote
import bg.taxfiller.accounting.model.Severity
import java.math.BigDecimal
import java.time.LocalDate

/** The rule pack a year was computed with, and what a person still has to check. */
data class CorporateBasis(
    val taxYear: Int,
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val verify: List<EngineNote>,
    val notChecked: List<EngineNote>,
)

/** One line of the working paper: the figure it starts from ([source]), what was applied and the result ([amount]). */
data class PaperLine(
    val section: String,
    val key: String,
    val ref: String?,
    val formCode: String?,
    val formRow: String?,
    val name: BgEn,
    val source: BigDecimal?,
    val percent: BigDecimal?,
    val amount: BigDecimal,
    val entered: Boolean,
    val difference: String?,
    val explanation: BgEn,
    val legalRef: String?,
    val verify: Boolean,
)

/** An asset of the tax plan after the year. */
data class AssetYear(
    val ref: String,
    val category: String,
    val taxValue: BigDecimal,
    val highestPercent: BigDecimal,
    val percent: BigDecimal,
    val months: Int,
    val depreciation: BigDecimal,
    val accumulated: BigDecimal,
    val left: BigDecimal,
)

/** A loss after the year; [usableUntil] is the last tax year for what is [left]. */
data class LossYear(
    val year: Int,
    val foreign: Boolean,
    val open: BigDecimal,
    val used: BigDecimal,
    val left: BigDecimal,
    val expired: Boolean,
    val usableUntil: Int?,
)

/** A temporary difference over the year: opening, added, reversed, closing. */
data class DifferenceYear(
    val code: String,
    val name: BgEn,
    val opening: BigDecimal,
    val added: BigDecimal,
    val reversed: BigDecimal,
    val closing: BigDecimal,
)

/** Interest for a forecast that was too low; [percent] and [amount] are null while the legal rate is not entered. */
data class ForecastInterest(
    val base: BigDecimal,
    val from: LocalDate,
    val to: LocalDate,
    val days: Int,
    val percent: BigDecimal?,
    val amount: BigDecimal?,
    val explanation: BgEn,
    val legalRef: String,
)

/** Something to file or pay for the year and until when; [effectiveDue] is moved past days off. */
data class YearDue(
    val ruleKey: String,
    val title: BgEn,
    val period: String,
    val due: LocalDate,
    val effectiveDue: LocalDate?,
    val legalRef: String,
)

/** One rule the year breaks or comes near to; never an amount. */
data class CorporateFinding(
    val code: String,
    val severity: Severity,
    val ref: String?,
    val field: String?,
    val text: BgEn,
    val legalRef: String?,
)

/** The year in one place. */
data class CorporateSummary(
    val accountingResult: BigDecimal,
    val increases: BigDecimal,
    val decreases: BigDecimal,
    val taxResult: BigDecimal,
    val taxProfit: BigDecimal,
    val taxLoss: BigDecimal,
    val lossUsed: BigDecimal,
    val taxPercent: BigDecimal,
    val tax: BigDecimal,
    val relief: BigDecimal,
    val annualTax: BigDecimal,
    val advancesPaid: BigDecimal,
    val toPay: BigDecimal,
    val overpaid: BigDecimal,
    val expenseTax: BigDecimal,
    val interest: BigDecimal,
    val totalDue: BigDecimal,
)

/** A computed year: the working paper, the registers after it, what is due and what the rules say about it. */
data class ComputedYear(
    val summary: CorporateSummary,
    val workingPaper: List<PaperLine>,
    val assets: List<AssetYear>,
    val losses: List<LossYear>,
    val differences: List<DifferenceYear>,
    val interest: ForecastInterest?,
    val due: List<YearDue>,
    val findings: List<CorporateFinding>,
    val blocked: Boolean,
)

/** tax-engine's whole answer. No file for the tax authority is ever made; [fileNote] says why. */
data class CorporateResult(
    val basis: CorporateBasis,
    val entityKind: String,
    val returnForm: String,
    val fileAvailable: Boolean,
    val fileNote: BgEn,
    val result: ComputedYear,
)

/**
 * tax-engine's company tax rules, asked with the caller's token. Throws `EngineUnavailableException` when it does not
 * answer and `EngineRefusedException` with its code when it does not take the year (`corporate_not_defined`, a bad code).
 */
fun interface CorporateEngine {
    fun compute(
        taxYear: Int,
        inputs: CorporateInputs,
    ): CorporateResult
}
