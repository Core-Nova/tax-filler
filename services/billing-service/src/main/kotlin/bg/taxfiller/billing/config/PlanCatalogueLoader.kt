package bg.taxfiller.billing.config

import bg.taxfiller.billing.model.PlanOffer
import java.math.BigDecimal

/**
 * Reads and checks `taxfiller.billing.plans.catalogue` at start-up (V31): a plan with a bad key, price, currency, term or
 * terms version stops the service with a message naming the plan key and the field (never a value), so a typo is
 * never sold. An empty catalogue is valid: nothing is on offer.
 */
object PlanCatalogueLoader {
    private val PLAN_KEY = Regex("^[a-z0-9][a-z0-9_-]{0,59}$")
    private val TEXT_VERSION = Regex("^[A-Za-z0-9][A-Za-z0-9.-]{0,31}$")
    private const val CENTS = 2
    private const val MAX_TERM_DAYS = 3660L

    /** Upper bound of `plan_purchase.price` (numeric(14, 2)). */
    private val MAX_PRICE = BigDecimal("999999999999.99")

    /** The offers of [catalogue]; [currencies] are the currencies of the `currency-since` calendar. */
    fun offers(
        catalogue: Map<String, BillingProperties.Plans.Plan>,
        currencies: Set<String>,
    ): List<PlanOffer> {
        val problems = catalogue.flatMap { (key, plan) -> problems(key, plan, currencies) }
        check(problems.isEmpty()) { "taxfiller.billing.plans.catalogue is not valid: ${problems.joinToString("; ")}" }
        return catalogue.map { (key, plan) ->
            PlanOffer(key, BigDecimal(plan.price.trim()), plan.currency.trim(), plan.termDays, plan.termsVersion.trim())
        }
    }

    private fun problems(
        key: String,
        plan: BillingProperties.Plans.Plan,
        currencies: Set<String>,
    ): List<String> =
        listOfNotNull(
            "$key: the key".takeUnless { PLAN_KEY.matches(key) },
            "$key.price".takeUnless { validPrice(plan.price) },
            "$key.currency".takeUnless { plan.currency.trim() in currencies },
            "$key.term-days".takeUnless { plan.termDays in 1..MAX_TERM_DAYS },
            "$key.terms-version".takeUnless { TEXT_VERSION.matches(plan.termsVersion.trim()) },
        )

    /** A decimal above 0 with at most 2 places that fits the column. */
    private fun validPrice(text: String): Boolean {
        val price = text.trim().toBigDecimalOrNull() ?: return false
        return price.signum() > 0 && price.scale() <= CENTS && price <= MAX_PRICE
    }
}
