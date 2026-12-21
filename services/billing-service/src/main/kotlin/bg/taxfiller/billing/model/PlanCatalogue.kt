package bg.taxfiller.billing.model

import java.math.BigDecimal
import java.time.Instant

/**
 * A paid plan on offer (V31): its key, its price as a decimal in [currency], the term the price covers and the version
 * of the plan's terms a buyer is shown. Configuration only (`taxfiller.billing.plans.catalogue`); the owner sets prices.
 */
data class PlanOffer(
    val key: String,
    val price: BigDecimal,
    val currency: String,
    val termDays: Long,
    val termsVersion: String,
)

/**
 * The plans a person can buy. A plan is offered at an instant only while its currency is the currency of that instant's
 * year (CY06), so a price set in one currency is never charged in another; an empty catalogue offers nothing.
 */
interface PlanCatalogue {
    /** The plans on offer at [at], by key. */
    fun offered(at: Instant): List<PlanOffer>

    /** The plan [key] when it is on offer at [at], else null. */
    fun offer(
        key: String,
        at: Instant,
    ): PlanOffer?
}
