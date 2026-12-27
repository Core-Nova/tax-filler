package bg.taxfiller.accounting.model.books

import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition
import java.math.BigDecimal
import java.time.LocalDate
import java.time.YearMonth
import java.util.UUID

/** Equal parts over [months] from [from], down to [residual]. */
data class AccountingPlan(
    val from: YearMonth,
    val months: Int,
    val residual: BigDecimal = BigDecimal.ZERO,
)

/**
 * The plan for the corporate return: [value] at [yearlyRate] percent from [from]. The [category] is the pack's code. The
 * rate is what a person entered; whether it may be so high is the pack's knowledge ([AssetTaxRules]), not this service's.
 */
data class TaxPlan(
    val category: String,
    val value: BigDecimal,
    val yearlyRate: BigDecimal,
    val from: YearMonth,
    /** Depreciated for tax before the books were kept here. */
    val before: BigDecimal = BigDecimal.ZERO,
)

/** How an asset left the company. */
data class Disposal(
    val on: LocalDate,
    val reason: String,
)

/** One fixed asset: what it cost, the accounts it is kept in and its two plans, which have nothing to do with each other. */
data class FixedAsset(
    val inventoryNumber: String,
    val name: String,
    val acquiredOn: LocalDate,
    val inUseFrom: LocalDate? = null,
    val cost: BigDecimal,
    val assetAccountId: UUID,
    val depreciationAccountId: UUID,
    val expenseAccountId: UUID,
    /** Null for what is not depreciated (land). */
    val accounting: AccountingPlan? = null,
    val tax: TaxPlan? = null,
    /** Depreciated in the accounts before the books were kept here. */
    val depreciatedBefore: BigDecimal = BigDecimal.ZERO,
    val document: EntryDocument? = null,
    val disposal: Disposal? = null,
)

/** An asset is `active` until it is sold, scrapped or lost. */
object AssetStatus {
    const val ACTIVE = "active"
    const val DISPOSED = "disposed"

    const val DISPOSED_ON = "disposedOn"
    const val REASON = "reason"

    val MACHINE =
        StateMachine<Unit>(
            RecordTypes.FIXED_ASSET,
            mapOf(ACTIVE to Tone.SUCCESS, DISPOSED to Tone.NEUTRAL),
            listOf(
                Transition("dispose", setOf(ACTIVE), DISPOSED, AccountingPermissions.WRITE, listOf(DISPOSED_ON, REASON)),
                Transition("restore", setOf(DISPOSED), ACTIVE, AccountingPermissions.WRITE),
            ),
        )
}

/** A higher rate a category allows some assets only: those bought from [acquiredFrom] on, a new investment, a limited use. */
data class ConditionalRate(
    val yearlyRate: BigDecimal,
    val acquiredFrom: LocalDate? = null,
)

/**
 * The highest yearly rate of a tax category, as a rule pack serves it: [yearlyRate] for every asset of it, and
 * [conditional] ones. Whether an asset meets a condition is not recorded, so a rate between the two is neither above the
 * cap nor checked.
 */
data class AssetTaxCap(
    val yearlyRate: BigDecimal,
    val packVersion: String,
    val conditional: List<ConditionalRate> = emptyList(),
) {
    /** The highest rate an asset bought on [acquiredOn] could have. */
    fun highest(acquiredOn: LocalDate): BigDecimal =
        conditional
            .filter { it.acquiredFrom == null || it.acquiredFrom <= acquiredOn }
            .fold(yearlyRate) { highest, option -> maxOf(highest, option.yearlyRate) }
}

/** What the rule packs asked for know of tax depreciation; null when the year or the category is not among it. */
fun interface AssetTaxRules {
    fun capOf(
        year: Int,
        category: String,
    ): AssetTaxCap?
}

/**
 * Where the highest rates come from (tax-engine). Asked before a transaction, for the years of a plan that have begun. It never fails: what it
 * could not learn is missing in the answer, and the plan says that the rate was not compared.
 */
fun interface AssetTaxCaps {
    fun of(years: IntRange): AssetTaxRules
}

/** One year of a plan: how many months, how much, and how much was depreciated at its end. */
data class PlanYear(
    val year: Int,
    val months: Int,
    val amount: BigDecimal,
    val accumulated: BigDecimal,
    val left: BigDecimal,
    /** Above the pack's highest rate for the category (tax plan only). */
    val aboveCap: Boolean = false,
)

/** Both plans of an asset, and how much of the accounting one is in the books. */
data class AssetPlans(
    val accounting: List<PlanYear>,
    val tax: List<PlanYear>,
    /** The amount of a usual month of the accounting plan. */
    val monthly: BigDecimal,
    /** In the books, drafts too, with what was depreciated before. */
    val booked: BigDecimal,
    val carrying: BigDecimal,
    val notChecked: List<String>,
)
