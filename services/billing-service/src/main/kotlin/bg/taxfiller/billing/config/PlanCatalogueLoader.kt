package bg.taxfiller.billing.config

import bg.taxfiller.billing.model.PlanLanguages
import bg.taxfiller.billing.model.PlanOffer
import bg.taxfiller.billing.model.PlanTexts
import bg.taxfiller.billing.model.PlanType
import bg.taxfiller.billing.model.TraderDetails
import java.math.BigDecimal

/**
 * Reads and checks `taxfiller.billing.plans.catalogue` and `.trader` at start-up (V31, V42): a plan with a bad key,
 * price, currency, term or terms version, without its type, its end, or its name, content, VAT statement, term statement
 * and terms in both languages, or any plan without the trader's details, stops the service with a message naming the plan
 * key and the field (never a value), so nothing is sold without what a buyer must be told (ЗЗП чл. 47, 49 `[verify]`).
 * An empty catalogue is valid: nothing is on offer.
 */
object PlanCatalogueLoader {
    private val PLAN_KEY = Regex("^[a-z0-9][a-z0-9_-]{0,59}$")
    private val TEXT_VERSION = Regex("^[A-Za-z0-9][A-Za-z0-9.-]{0,31}$")

    /**
     * Text the confirmation e-mail prints: what notification-service's `plan_text` parameter takes, so no mail is refused.
     * No currency sign and no line break.
     */
    private val MAIL_TEXT = Regex("^[\\p{L}\\p{N}][\\p{L}\\p{M}\\p{N} ,.;:()„“”\"'’&/+№%–-]*$")
    private val EMAIL = Regex("^[^\\s@<>]+@[^\\s@<>]+$")
    private const val CENTS = 2
    private const val MAX_TERM_DAYS = 3660L
    private const val MAX_NAME = 80
    private const val MAX_LINE = 300
    private const val MAX_INCLUDED = 6

    /** The only thing `renewal` may say: the service renews nothing. */
    private const val ENDS = "ends"

    /** Upper bound of `plan_purchase.price` (numeric(14, 2)). */
    private val MAX_PRICE = BigDecimal("999999999999.99")

    /** The offers of [catalogue]; [currencies] are the currencies of the `currency-since` calendar. */
    fun offers(
        catalogue: Map<String, BillingProperties.Plans.Plan>,
        currencies: Set<String>,
    ): List<PlanOffer> {
        val problems = catalogue.flatMap { (key, plan) -> problems(key, plan, currencies) + textProblems(key, plan) }
        check(problems.isEmpty()) { "taxfiller.billing.plans.catalogue is not valid: ${problems.joinToString("; ")}" }
        return catalogue.map { (key, plan) ->
            PlanOffer(
                key,
                BigDecimal(plan.price.trim()),
                plan.currency.trim(),
                plan.termDays,
                plan.termsVersion.trim(),
                PlanType.fromCode(plan.type.trim())!!,
                PlanLanguages.ALL.associateWith { texts(plan.texts.getValue(it)) },
            )
        }
    }

    /** Who sells the plans; null with an empty catalogue ([needed] false) and nothing configured. */
    fun trader(
        trader: BillingProperties.Plans.Trader,
        needed: Boolean,
    ): TraderDetails? {
        if (!needed) return null
        val problems =
            listOfNotNull(
                "name".takeUnless { mailText(trader.name, MAX_LINE) },
                "address".takeUnless { mailText(trader.address, MAX_LINE) },
                "registration-number".takeUnless { mailText(trader.registrationNumber, MAX_NAME) },
                "email".takeUnless { EMAIL.matches(trader.email.trim()) },
                // a leading + is part of a telephone number
                "phone".takeUnless { mailText(trader.phone.trim().removePrefix("+"), MAX_NAME) },
                "vat-number".takeUnless { trader.vatNumber.isBlank() || mailText(trader.vatNumber, MAX_NAME) },
            )
        check(problems.isEmpty()) { "taxfiller.billing.plans.trader is not valid, and a plan is on offer: ${problems.joinToString("; ")}" }
        return TraderDetails(
            trader.name.trim(),
            trader.address.trim(),
            trader.registrationNumber.trim(),
            trader.email.trim(),
            trader.phone.trim(),
            trader.vatNumber.trim().ifEmpty { null },
        )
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
            "$key.type".takeUnless { PlanType.fromCode(plan.type.trim()) != null },
            "$key.renewal".takeUnless { plan.renewal.trim() == ENDS },
        )

    private fun textProblems(
        key: String,
        plan: BillingProperties.Plans.Plan,
    ): List<String> =
        PlanLanguages.ALL.flatMap { language ->
            val at = "$key.texts.$language"
            val text = plan.texts[language] ?: BillingProperties.Plans.Texts()
            listOfNotNull(
                "$at.name".takeUnless { mailText(text.name, MAX_NAME) },
                "$at.includes".takeUnless { text.includes.size in 1..MAX_INCLUDED && text.includes.all { mailText(it, MAX_LINE) } },
                "$at.vat-statement".takeUnless { mailText(text.vatStatement, MAX_LINE) },
                "$at.term-statement".takeUnless { mailText(text.termStatement, MAX_LINE) },
                "$at.terms".takeUnless { text.terms.isNotBlank() },
            )
        }

    private fun texts(text: BillingProperties.Plans.Texts): PlanTexts =
        PlanTexts(
            text.name.trim(),
            text.includes.map { it.trim() },
            text.vatStatement.trim(),
            text.termStatement.trim(),
            text.terms.trim(),
        )

    private fun mailText(
        text: String,
        max: Int,
    ): Boolean = text.trim().let { it.length in 1..max && MAIL_TEXT.matches(it) }

    /** A decimal above 0 with at most 2 places that fits the column. */
    private fun validPrice(text: String): Boolean {
        val price = text.trim().toBigDecimalOrNull() ?: return false
        return price.signum() > 0 && price.scale() <= CENTS && price <= MAX_PRICE
    }
}
