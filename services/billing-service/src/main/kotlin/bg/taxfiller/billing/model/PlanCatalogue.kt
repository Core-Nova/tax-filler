package bg.taxfiller.billing.model

import java.math.BigDecimal
import java.time.Instant

/** What a plan is sold as (V42): it decides what the plan's full performance is and what ending it early refunds. */
enum class PlanType(
    val code: String,
) {
    /** Use of the service for a term: performed in full only when the term has ended. */
    TERM("term"),

    /** One return, for the tax year and country named in the purchase: performed in full when that return is prepared. */
    ONE_RETURN("one_return"),
    ;

    companion object {
        fun fromCode(code: String): PlanType? = entries.firstOrNull { it.code == code }
    }
}

/**
 * What a buyer is told of a plan in one language (ЗЗП чл. 47, ал. 1; чл. 49, ал. 2 `[verify]`): its [name], what it
 * [includes], that the price is final with VAT ([vatStatement]), when it ends and that it does not renew
 * ([termStatement]), and the plan's own [terms] at the offer's terms version.
 */
data class PlanTexts(
    val name: String,
    val includes: List<String>,
    val vatStatement: String,
    val termStatement: String,
    val terms: String,
)

/** Who sells the plans (ЗЗП чл. 47, ал. 1, т. 2 to 4 `[verify]`), from configuration; [vatNumber] when registered for VAT. */
data class TraderDetails(
    val name: String,
    val address: String,
    val registrationNumber: String,
    val email: String,
    val phone: String,
    val vatNumber: String? = null,
)

/**
 * A paid plan on offer (V31): its key, its final price with VAT as a decimal in [currency], the term the price covers
 * and the version of the plan's terms a buyer is shown; since V42 its [type] and its [texts] by language (`bg`, `en`).
 * Configuration only (`taxfiller.billing.plans.catalogue`); the owner sets prices.
 */
data class PlanOffer(
    val key: String,
    val price: BigDecimal,
    val currency: String,
    val termDays: Long,
    val termsVersion: String,
    val type: PlanType,
    val texts: Map<String, PlanTexts>,
)

/**
 * The plans a person can buy. A plan is offered at an instant only while its currency is the currency of that instant's
 * year (CY06), so a price set in one currency is never charged in another; an empty catalogue offers nothing.
 */
interface PlanCatalogue {
    /** Who sells them; null only while the catalogue is empty. */
    val trader: TraderDetails?

    /** The plans on offer at [at], by key. */
    fun offered(at: Instant): List<PlanOffer>

    /** The plan [key] when it is on offer at [at], else null. */
    fun offer(
        key: String,
        at: Instant,
    ): PlanOffer?
}

/** The languages every plan is described in (the product's two languages). */
object PlanLanguages {
    const val BG = "bg"
    const val EN = "en"
    val ALL = listOf(BG, EN)
}
