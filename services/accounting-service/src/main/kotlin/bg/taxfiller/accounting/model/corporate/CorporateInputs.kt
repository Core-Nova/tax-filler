package bg.taxfiller.accounting.model.corporate

import java.math.BigDecimal
import java.time.LocalDate

/** The yearly figures of the statements. The separate ones are exempt or taxed in another way. */
data class Statements(
    val income: BigDecimal,
    val expenses: BigDecimal,
    val netSales: BigDecimal? = null,
    val separateIncome: BigDecimal = BigDecimal.ZERO,
    val separateExpenses: BigDecimal = BigDecimal.ZERO,
)

/** A tax adjustment by the rule pack's [code]; [ref] is what the person calls it. */
data class Adjustment(
    val code: String,
    val direction: String,
    val amount: BigDecimal,
    val ref: String? = null,
) {
    companion object {
        val DIRECTIONS = setOf("INCREASE", "DECREASE")
    }
}

/**
 * An asset of the tax plan, named by [ref]. [accumulated] is the tax depreciation of earlier years, [accounting] this
 * year's depreciation in the books: the register shows the two side by side and only their sums meet in the return.
 */
data class Asset(
    val ref: String,
    val category: String,
    val taxValue: BigDecimal,
    val accumulated: BigDecimal = BigDecimal.ZERO,
    val accounting: BigDecimal = BigDecimal.ZERO,
    val months: Int = YEAR,
    val percent: BigDecimal? = null,
    val option: String? = null,
    val acquiredOn: LocalDate? = null,
    val limitedYears: Int? = null,
) {
    companion object {
        const val YEAR = 12
    }
}

/** An amount given to one kind of recipient. */
data class Donation(
    val kind: String,
    val amount: BigDecimal,
    val ref: String? = null,
)

/** Interest that counts for thin capitalisation, with the average debt and equity of the year. [allExpense]: every interest expense. */
data class DebtInterest(
    val expense: BigDecimal,
    val income: BigDecimal = BigDecimal.ZERO,
    val averageDebt: BigDecimal? = null,
    val averageEquity: BigDecimal? = null,
    val allExpense: BigDecimal? = null,
)

/** A tax loss of [year], and how much of it the years since have [used]. */
data class TaxLoss(
    val year: Int,
    val amount: BigDecimal,
    val used: BigDecimal = BigDecimal.ZERO,
    val foreign: Boolean = false,
)

/** An untaxed temporary difference of earlier years that is still open. */
data class OpenDifference(
    val code: String,
    val amount: BigDecimal,
)

/** Social expenses in kind; [personMonths] is people times months. */
data class SocialExpense(
    val kind: String,
    val amount: BigDecimal,
    val personMonths: Int = 0,
    val ref: String? = null,
)

/** The yearly cost of an asset of the company that is used privately as well. */
data class PersonalUse(
    val kind: String,
    val cost: BigDecimal,
    val method: String = FLAT,
    val privateUnits: Int? = null,
    val totalUnits: Int? = null,
    val ref: String? = null,
) {
    companion object {
        const val FLAT = "FLAT"
        val METHODS = setOf(FLAT, "UNITS")
    }
}

/** The expenses under the tax on expenses. */
data class ExpenseTax(
    val representative: BigDecimal = BigDecimal.ZERO,
    val social: List<SocialExpense> = emptyList(),
    val personalUse: List<PersonalUse> = emptyList(),
    val publicDebts: Boolean? = null,
    val taxedByCompany: Boolean? = null,
)

/** The advance instalments of the year as declared and as paid. */
data class AdvancesMade(
    val kind: String,
    val declared: BigDecimal,
    val paid: BigDecimal,
    val voluntary: Boolean = false,
    /** The legal interest rate of the year: the rule pack does not hold it. */
    val yearlyInterestPercent: BigDecimal? = null,
) {
    companion object {
        val KINDS = setOf("NONE", "QUARTERLY", "MONTHLY")
    }
}

/**
 * What a person enters for a company's tax year. Codes, kinds and categories are the rule pack's (tax-engine's
 * `corporate/layout`); this service keeps them and reads no meaning into them. A change is a merge patch of these fields.
 */
data class CorporateInputs(
    val entityKind: String = COMPANY,
    /** Null until somebody enters them: without them there is nothing to compute. */
    val statements: Statements? = null,
    val adjustments: List<Adjustment> = emptyList(),
    val assets: List<Asset> = emptyList(),
    /** Depreciation in the books of assets that are not in [assets]. */
    val otherDepreciation: BigDecimal = BigDecimal.ZERO,
    val donations: List<Donation> = emptyList(),
    val interest: DebtInterest? = null,
    val losses: List<TaxLoss> = emptyList(),
    val openDifferences: List<OpenDifference> = emptyList(),
    val expenseTax: ExpenseTax? = null,
    val advances: AdvancesMade? = null,
    /** A tax relief the person worked out; the rule pack holds none. */
    val relief: BigDecimal = BigDecimal.ZERO,
) {
    /** All depreciation the books show for the year. */
    fun accountingDepreciation(): BigDecimal = assets.fold(otherDepreciation) { sum, asset -> sum + asset.accounting }

    companion object {
        const val COMPANY = "company"
    }
}
