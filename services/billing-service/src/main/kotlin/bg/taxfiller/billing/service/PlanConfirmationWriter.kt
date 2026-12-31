package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.PlanConfirmation
import bg.taxfiller.billing.model.PlanLanguages
import bg.taxfiller.billing.model.PlanOffer
import bg.taxfiller.billing.model.PlanPurchase
import bg.taxfiller.billing.model.PlanType
import bg.taxfiller.billing.model.TraderDetails
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/** The wording of one kind of consent, by version and language (`plans/consent-texts.yaml`). */
typealias ConsentWording = Map<String, Map<String, String>>

/** The fixed texts of the confirmation: the [templates] by language and the wording of the two consents. */
data class ConfirmationTexts(
    val templates: Map<String, String>,
    val requests: ConsentWording,
    val acknowledgements: ConsentWording,
)

/**
 * Writes the confirmation of a purchase (V42, ЗЗП чл. 49, ал. 8 `[verify]`): the trader, what the plan includes, the final
 * price with VAT, the term, the right of withdrawal with the model form, the exact words of the two consents and the
 * plan's own terms, in both languages, from the offer as it was bought. Times are those of [zone].
 *
 * It is the only place that puts the price on paper: events carry no amounts and the e-mail built from them names this
 * document instead. It is stored as written, so nothing the catalogue or the terms say later changes it.
 */
class PlanConfirmationWriter(
    private val texts: ConfirmationTexts,
    private val trader: TraderDetails?,
    private val zone: ZoneId,
) {
    fun write(
        purchase: PlanPurchase,
        offer: PlanOffer,
    ): PlanConfirmation =
        PlanConfirmation(
            purchase.id,
            purchase.holderId,
            purchase.concludedAt,
            PlanLanguages.ALL.associateWith { fill(texts.templates.getValue(it), values(purchase, offer, it)) },
        )

    private fun values(
        purchase: PlanPurchase,
        offer: PlanOffer,
        language: String,
    ): Map<String, String?> {
        val plan = offer.texts.getValue(language)
        val covered = purchase.coveredReturn
        val early = purchase.earlyStart
        return seller() +
            mapOf(
                "purchase" to purchase.id.toString(),
                "concluded" to minute(purchase.concludedAt),
                "concluded_day" to day(purchase.concludedAt),
                "plan" to plan.name,
                "includes" to plan.includes.joinToString("\n") { "- $it" },
                "return" to covered?.country,
                "return_year" to covered?.taxYear?.toString(),
                "term_plan" to "yes".takeIf { purchase.type == PlanType.TERM },
                "price" to "${purchase.price.toPlainString()} ${purchase.currency}",
                "vat_statement" to plan.vatStatement,
                "term_statement" to plan.termStatement,
                "starts" to day(purchase.serviceStartsAt),
                // the end is exclusive: the last day to withdraw is the one before it
                "withdrawal_day" to day(purchase.withdrawalEndsAt.minusNanos(1)),
                "request" to early?.let { texts.requests[it.requestVersion]?.get(language) },
                "request_version" to early?.requestVersion,
                "acknowledgement" to early?.let { texts.acknowledgements[it.acknowledgementVersion]?.get(language) },
                "ack_version" to early?.acknowledgementVersion,
                "consent_at" to early?.requestedAt?.let(::minute),
                "terms_version" to offer.termsVersion,
                "terms" to plan.terms,
            )
    }

    private fun seller(): Map<String, String?> {
        val seller = checkNotNull(trader) { "a plan is sold by a named trader" }
        return mapOf(
            "trader_name" to seller.name,
            "trader_address" to seller.address,
            "trader_number" to seller.registrationNumber,
            "trader_vat" to seller.vatNumber,
            "trader_email" to seller.email,
            "trader_phone" to seller.phone,
        )
    }

    /** [template] with its `{{#key}}...{{/key}}` parts kept where the key has a value, then every `{{key}}` in one pass. */
    private fun fill(
        template: String,
        values: Map<String, String?>,
    ): String {
        val kept = SECTION.replace(template) { if (values[it.groupValues[1]] == null) "" else it.groupValues[2] }
        return KEY.replace(kept) { checkNotNull(values[it.groupValues[1]]) { "no value for ${it.groupValues[1]}" } }
    }

    private fun day(at: Instant): String = DAY.format(at.atZone(zone))

    private fun minute(at: Instant): String = MINUTE.format(at.atZone(zone))

    private companion object {
        val SECTION = Regex("\\{\\{#(\\w+)}}(.*?)\\{\\{/\\1}}", RegexOption.DOT_MATCHES_ALL)
        val KEY = Regex("\\{\\{(\\w+)}}")
        val DAY: DateTimeFormatter = DateTimeFormatter.ofPattern("dd.MM.yyyy")
        val MINUTE: DateTimeFormatter = DateTimeFormatter.ofPattern("dd.MM.yyyy, HH:mm")
    }
}
