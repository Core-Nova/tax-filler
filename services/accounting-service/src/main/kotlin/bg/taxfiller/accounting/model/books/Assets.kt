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

/** The highest yearly rate of a tax category, as a rule pack serves it. */
data class AssetTaxCap(
    val yearlyRate: BigDecimal,
    val packVersion: String,
)

/**
 * What the rule pack knows of tax depreciation. Until tax-engine serves the categories (`/corporate`), the answer is
 * null: the rate of the record is used as it is and the plan says that nobody compared it.
 */
fun interface AssetTaxRules {
    fun capOf(
        year: Int,
        category: String,
    ): AssetTaxCap?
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
