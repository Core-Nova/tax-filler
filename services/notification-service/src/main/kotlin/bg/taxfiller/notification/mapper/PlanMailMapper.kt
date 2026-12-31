package bg.taxfiller.notification.mapper

import bg.taxfiller.notification.model.PlanEndedEvent
import bg.taxfiller.notification.model.PlanMailEvent
import bg.taxfiller.notification.model.PlanPurchasedEvent
import bg.taxfiller.notification.model.PlanWithdrawnEvent
import bg.taxfiller.notification.model.StatementContent
import bg.taxfiller.notification.model.TemplateLocale
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/**
 * Turns a plan event into template parameters: dates (in [zone], the day the person saw) and versions, plus links to the
 * account page and the terms. The receipt of a withdrawal also has the time of day and the statement itself: the name
 * given in it, the plan, the day of the contract and the address the receipt goes to (ЗЗП чл. 52а, ал. 5). The confirmation of a
 * contract says what was sold and by whom in the reader's language (V42); the price stays out, as in every mail, and a link
 * leads to the full confirmation billing-service stored with it. Never an amount. [refundDays] is the period for the refund after a withdrawal (`[verify]`, ЗЗП чл. 55).
 */
class PlanMailMapper(
    /** The address of a path in the web app (`LinkBuilder.web`). */
    private val webLink: (String) -> String,
    private val zone: ZoneId,
    private val refundDays: Long,
) {
    /** [email] is the address the mail goes to; only the receipt of a withdrawal prints it, inside the statement. */
    fun params(
        event: PlanMailEvent,
        email: String,
        locale: TemplateLocale,
    ): Map<String, String> =
        when (event) {
            is PlanPurchasedEvent -> purchased(event) + sold(event, locale)
            is PlanEndedEvent -> ended(event)
            is PlanWithdrawnEvent -> withdrawn(event) + statement(event.statement, email)
        }

    private fun purchased(event: PlanPurchasedEvent): Map<String, String> {
        val base =
            mapOf(
                "date" to day(event.concludedAt),
                // the end is exclusive: the last day to withdraw is the day before it, as the person sees it
                "withdrawal_date" to day(event.withdrawalEndsAt.minusNanos(1)),
                "start_date" to day(event.serviceStartsAt),
                "link" to webLink(ACCOUNT_PATH),
                "terms_link" to webLink(TERMS_PATH),
            )
        val early = event.earlyStart ?: return base
        return base +
            mapOf(
                "request_version" to early.requestVersion,
                "request_date" to day(early.requestedAt),
                "ack_version" to early.acknowledgementVersion,
                "ack_date" to day(early.acknowledgedAt),
            )
    }

    private fun sold(
        event: PlanPurchasedEvent,
        locale: TemplateLocale,
    ): Map<String, String> {
        val sold = event.sold ?: return emptyMap()
        val plan = sold.descriptions.getValue(locale)
        val told =
            mapOf(
                "plan" to plan.name,
                "includes" to plan.includes.joinToString("; ") { it.removeSuffix(".") },
                "vat_statement" to plan.vatStatement,
                "term_statement" to plan.termStatement,
                "trader_name" to sold.seller.name,
                "trader_address" to sold.seller.address,
                "trader_number" to sold.seller.registrationNumber,
                "trader_email" to sold.seller.email,
                "trader_phone" to sold.seller.phone,
                "confirmation_link" to webLink("$ACCOUNT_PATH?confirmation=${event.purchaseId}"),
            )
        return sold.coveredReturn?.let { told + ("covered_return" to it) } ?: told
    }

    private fun ended(event: PlanEndedEvent): Map<String, String> {
        val base =
            mapOf(
                "date" to day(event.endedAt),
                "time" to LocalTime.ofInstant(event.endedAt, zone).format(HOUR_AND_MINUTE),
                "contract_date" to day(event.concludedAt),
                "link" to webLink(ACCOUNT_PATH),
            )
        return if (event.refundDue) base + ("refund_date" to refundBy(event.endedAt)) else base
    }

    /** The last day a refund asked for at [at] is due. */
    private fun refundBy(at: Instant): String = LocalDate.ofInstant(at, zone).plusDays(refundDays).toString()

    private fun withdrawn(event: PlanWithdrawnEvent): Map<String, String> {
        val base =
            mapOf(
                "date" to day(event.receivedAt),
                "time" to LocalTime.ofInstant(event.receivedAt, zone).format(HOUR_AND_MINUTE),
                "statement_version" to event.statementVersion,
                "link" to webLink(ACCOUNT_PATH),
            )
        return if (event.refundDue) base + ("refund_date" to refundBy(event.receivedAt)) else base
    }

    private fun statement(
        content: StatementContent?,
        email: String,
    ): Map<String, String> {
        if (content == null) return emptyMap()
        return mapOf(
            "consumer_name" to content.consumerName,
            "plan" to content.planKey,
            "contract_date" to day(content.concludedAt),
            "email" to email,
        )
    }

    private fun day(at: Instant): String = LocalDate.ofInstant(at, zone).toString()

    private companion object {
        const val ACCOUNT_PATH = "/account"
        const val TERMS_PATH = "/legal/terms"
        val HOUR_AND_MINUTE: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm")
    }
}
