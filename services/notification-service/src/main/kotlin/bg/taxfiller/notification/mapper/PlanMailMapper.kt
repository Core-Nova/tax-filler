package bg.taxfiller.notification.mapper

import bg.taxfiller.notification.model.PlanMailEvent
import bg.taxfiller.notification.model.PlanPurchasedEvent
import bg.taxfiller.notification.model.PlanWithdrawnEvent
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * Turns a plan event into template parameters: dates (in [zone], the day the person saw) and versions, plus links to the
 * account page and the terms. [refundDays] is the period for the refund after a withdrawal (`[verify]`, ЗЗП чл. 55).
 */
class PlanMailMapper(
    /** The address of a path in the web app (`LinkBuilder.web`). */
    private val webLink: (String) -> String,
    private val zone: ZoneId,
    private val refundDays: Long,
) {
    fun params(event: PlanMailEvent): Map<String, String> =
        when (event) {
            is PlanPurchasedEvent -> purchased(event)
            is PlanWithdrawnEvent -> withdrawn(event)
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

    private fun withdrawn(event: PlanWithdrawnEvent): Map<String, String> {
        val base =
            mapOf(
                "date" to day(event.receivedAt),
                "statement_version" to event.statementVersion,
                "link" to webLink(ACCOUNT_PATH),
            )
        if (!event.refundDue) return base
        val refundBy = LocalDate.ofInstant(event.receivedAt, zone).plusDays(refundDays)
        return base + ("refund_date" to refundBy.toString())
    }

    private fun day(at: Instant): String = LocalDate.ofInstant(at, zone).toString()

    private companion object {
        const val ACCOUNT_PATH = "/account"
        const val TERMS_PATH = "/legal/terms"
    }
}
