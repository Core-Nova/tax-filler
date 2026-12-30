package bg.taxfiller.engine.model

import com.fasterxml.jackson.databind.annotation.JsonDeserialize
import com.fasterxml.jackson.databind.annotation.JsonSerialize
import java.math.BigDecimal
import java.time.LocalDate

/** Whether a tax adjustment raises or lowers the result (columns А and Б of the return). */
enum class CorporateDirection { INCREASE, DECREASE }

/** The yearly figures of the statements. [separateIncome] and [separateExpenses]: taxed in another way or exempt (rows 4 and 5). */
data class CorporateStatements(
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val income: BigDecimal,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val expenses: BigDecimal,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val netSales: BigDecimal? = null,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val separateIncome: BigDecimal = Amounts.NONE,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val separateExpenses: BigDecimal = Amounts.NONE,
)

/** One tax adjustment a person entered; [code] is one of the pack's, [ref] the caller's id. */
data class CorporateAdjustment(
    val code: String,
    val direction: CorporateDirection,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val amount: BigDecimal,
    val ref: String? = null,
)

/**
 * An asset of the tax plan. [accumulated]: tax depreciation of earlier years. [months] in use in the year. [percent]: a chosen rate, the
 * highest one when left out. [option]: one of the category's higher rates; [limitedYears]: for assets with a limited period of use.
 */
data class CorporateAsset(
    val ref: String,
    val category: String,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val taxValue: BigDecimal,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val accumulated: BigDecimal = Amounts.NONE,
    val months: Int = FULL_YEAR,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val percent: BigDecimal? = null,
    val option: String? = null,
    val acquiredOn: LocalDate? = null,
    val limitedYears: Int? = null,
) {
    /** The default: in use all year. */
    companion object {
        const val FULL_YEAR = 12
    }
}

/** Depreciation: the accounting expense goes out, the tax amount of [assets] goes in. */
data class CorporateDepreciation(
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val accounting: BigDecimal,
    val assets: List<CorporateAsset> = emptyList(),
)

/** A tax loss of [year]; [used] in the years since. */
data class CorporateLossInput(
    val year: Int,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val amount: BigDecimal,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val used: BigDecimal = Amounts.NONE,
    val foreign: Boolean = false,
)

/** Donations booked as an expense, by kind of recipient. */
data class CorporateDonation(
    val kind: String,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val amount: BigDecimal,
    val ref: String? = null,
)

/**
 * Interest that counts for thin capitalisation ([expense]), with the average debt and equity of the year. [allExpense]: every interest
 * expense, that of banks and leases too, for the result before interest and for the net borrowing cost; left out: [expense].
 */
data class CorporateInterest(
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val expense: BigDecimal,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val allExpense: BigDecimal? = null,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val income: BigDecimal = Amounts.NONE,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val averageDebt: BigDecimal? = null,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val averageEquity: BigDecimal? = null,
)

/** Untaxed temporary differences of earlier years that are still open, by adjustment code. */
data class CorporateOpenDifference(
    val code: String,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val amount: BigDecimal,
)

/** Social expenses in kind: [personMonths] is the number of people times the months they had them. */
data class CorporateSocialExpense(
    val kind: String,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val amount: BigDecimal,
    val personMonths: Int = 0,
    val ref: String? = null,
)

/** How the private use of an asset is measured: a flat share, or units (kilometres or hours) of private and of all use. */
enum class CorporateUseMethod { FLAT, UNITS }

/** The yearly [cost] of an asset used privately as well. */
data class CorporatePersonalUse(
    val kind: String,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val cost: BigDecimal,
    val method: CorporateUseMethod = CorporateUseMethod.FLAT,
    val privateUnits: Long? = null,
    val totalUnits: Long? = null,
    val ref: String? = null,
)

/**
 * The expenses under the expense tax. [publicDebts]: enforceable public debts existed (they end an exemption). [taxedByCompany]: the
 * choice for this year, made in the return of the year before, to tax benefits in kind here and not as income of the person.
 */
data class CorporateExpenseTaxInput(
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val representative: BigDecimal = Amounts.NONE,
    val social: List<CorporateSocialExpense> = emptyList(),
    val personalUse: List<CorporatePersonalUse> = emptyList(),
    val publicDebts: Boolean? = null,
    val taxedByCompany: Boolean? = null,
)

/** Which advance instalments an entity makes. */
enum class CorporateInstalments { NONE, QUARTERLY, MONTHLY }

/**
 * The advance instalments of the year: [declared] in the declaration, [paid] by the tax account. [voluntary]: a new company chose them.
 * [yearlyInterestPercent]: the legal interest rate of the year; the pack does not hold it.
 */
data class CorporateAdvancesMade(
    val kind: CorporateInstalments,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val declared: BigDecimal,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val paid: BigDecimal,
    val voluntary: Boolean = false,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val yearlyInterestPercent: BigDecimal? = null,
)

/** Everything the yearly return is computed from (TX13). No name or identifier: the calculation needs none. */
data class CorporateReturnInput(
    val entityKind: String,
    val statements: CorporateStatements,
    val adjustments: List<CorporateAdjustment> = emptyList(),
    val depreciation: CorporateDepreciation? = null,
    val donations: List<CorporateDonation> = emptyList(),
    val interest: CorporateInterest? = null,
    val losses: List<CorporateLossInput> = emptyList(),
    val openDifferences: List<CorporateOpenDifference> = emptyList(),
    val expenseTax: CorporateExpenseTaxInput? = null,
    val advances: CorporateAdvancesMade? = null,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val relief: BigDecimal = Amounts.NONE,
) {
    override fun toString(): String = "CorporateReturnInput(entityKind=$entityKind)"
}

/**
 * What decides the advance instalments. [netSalesTwoYearsBefore]: of the year before the previous one. [foundedYear] and [reorganised]:
 * a new company makes none unless it chose to ([voluntary]) or came from a reorganisation. [expectedProfit]: what the year now looks
 * like, compared with [forecastProfit].
 */
data class CorporateAdvancesInput(
    val entityKind: String,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val forecastProfit: BigDecimal,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val netSalesTwoYearsBefore: BigDecimal? = null,
    val foundedYear: Int? = null,
    val reorganised: Boolean = false,
    val voluntary: Boolean = false,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val expectedProfit: BigDecimal? = null,
) {
    override fun toString(): String = "CorporateAdvancesInput(entityKind=$entityKind)"
}

/**
 * One payment under the withholding tax. [date]: of the decision for a dividend, of the accrual for other income. [treatyPercent]: the
 * rate of a tax treaty as the caller read it; [residenceProof]: the certificate is there. [yearTotal]: all income of the person from
 * this payer in the year.
 */
data class CorporatePayment(
    val ref: String,
    val kind: String,
    val date: LocalDate,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val amount: BigDecimal,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val treatyPercent: BigDecimal? = null,
    val residenceProof: Boolean = false,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val yearTotal: BigDecimal? = null,
)

/** The facts a dividend depends on. */
data class CorporateDistribution(
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val distributableProfit: BigDecimal,
    val statementsAdopted: Boolean,
    val decisionMinuted: Boolean,
)

/** Dividends and income of foreign persons (TX13). */
data class CorporateWithholdingInput(
    val payments: List<CorporatePayment>,
    val distribution: CorporateDistribution? = null,
) {
    override fun toString(): String = "CorporateWithholdingInput(payments=${payments.size})"
}

/** The three figures of a year end. */
data class CorporateYearEnd(
    val year: Int,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val assets: BigDecimal,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val netSales: BigDecimal,
    val staff: Int,
)

/**
 * Year ends for the size category and the audit test. [category]: the one of the first year when it is known. [financingReceived]:
 * received in the year plus what earlier years left unused at its end. [adoptionMediation]: a public-benefit organisation that mediates
 * in international adoption.
 */
data class CorporateSizeInput(
    val entityKind: String,
    val years: List<CorporateYearEnd>,
    val category: String? = null,
    val publicInterest: Boolean = false,
    val publicBenefit: Boolean = false,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val financingReceived: BigDecimal? = null,
    val adoptionMediation: Boolean = false,
) {
    override fun toString(): String = "CorporateSizeInput(entityKind=$entityKind)"
}
