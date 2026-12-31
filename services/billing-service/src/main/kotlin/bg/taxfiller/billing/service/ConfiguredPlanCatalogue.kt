package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.PlanCatalogue
import bg.taxfiller.billing.model.PlanOffer
import bg.taxfiller.billing.model.TraderDetails
import bg.taxfiller.common.CurrencyCalendar
import java.time.Instant
import java.time.ZoneId

/**
 * The [PlanCatalogue] of `taxfiller.billing.plans.catalogue` (V31), already checked at start-up (`PlanCatalogueLoader`).
 * A plan is on offer while its currency is the currency of the year of the instant in [zone] (CY06, the
 * `currency-since` calendar), so a price set in leva is never charged after the change to the euro.
 */
class ConfiguredPlanCatalogue(
    offers: List<PlanOffer>,
    private val currencies: CurrencyCalendar,
    private val zone: ZoneId,
    override val trader: TraderDetails? = null,
) : PlanCatalogue {
    private val byKey = offers.sortedBy { it.key }.associateBy { it.key }

    override fun offered(at: Instant): List<PlanOffer> {
        val currency = currencies.currencyOf(at.atZone(zone).year) ?: return emptyList()
        return byKey.values.filter { it.currency == currency }
    }

    override fun offer(
        key: String,
        at: Instant,
    ): PlanOffer? {
        val offer = byKey[key] ?: return null
        val currency = currencies.currencyOf(at.atZone(zone).year)
        return offer.takeIf { it.currency == currency }
    }
}
