package bg.taxfiller.insights.model

import bg.taxfiller.common.Currency
import bg.taxfiller.common.Money
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.StreamSpec
import java.util.UUID

/** Feature flags read through the shared flag client (libs/flags). [firmId] is the targeting key, [roles] the firm roles. */
fun interface FeatureFlags {
    fun enabled(
        key: String,
        firmId: String?,
        roles: Set<String>,
    ): Boolean

    companion object {
        /** The flag the whole service sits behind; off, every `/v1` route answers 404. */
        const val INSIGHTS = "firm.insights"

        /** Client feedback (AF43): the satisfaction reports are behind it (404 while off). */
        const val FEEDBACK = "firm.feedback"

        /** Firm reports (AF36): the job, deadline-month, hours and revenue reports and the CSV export are behind it (404 while off). */
        const val REPORTS = "firm.reports"
    }
}

/** One subject the read models are fed from: its stream and the handler that applies its events. */
data class Subscription(
    val stream: StreamSpec,
    val subject: String,
    /** The durable consumer's name (asyncapi: `insights-<producer>-<event>`). */
    val durable: String,
    val handler: (Event) -> Unit,
)

/**
 * Reads every message a stream still holds on one subject, oldest first, and hands each to the handler; answers how
 * many it read. The rebuild runs the read models' handlers over the streams with it.
 */
fun interface StreamReplay {
    fun replay(subscription: Subscription): Int
}

/** The bearer token of the request on this thread (already verified), to read billing-service as the caller. */
fun interface BearerTokenSource {
    fun current(): String?
}

/**
 * The totals of firm invoices, read from billing-service (`GET /v1/invoice-totals`) with the caller's token so billing
 * applies its own permission (`invoice.read`) and client restrictions. Events carry no amounts (owner decision,
 * 2026-12-11). An invoice billing does not return (unknown, a draft, hidden from the caller) is absent from the answer.
 */
fun interface BillingTotals {
    /** Each invoice's total and paid so far in its own currency; throws [BillingUnavailableException] when billing does not answer in time. */
    fun totals(
        invoiceIds: Collection<UUID>,
        bearerToken: String?,
    ): Map<UUID, InvoiceAmount>
}

/**
 * One invoice's [total] and what was [paid] on it so far, both in the invoice's own currency (never mixed). Billing
 * answers them at the time of the report, so they are never stored here.
 */
data class InvoiceAmount(
    val total: Money,
    val paid: Money = Money.zero(total.currency),
) {
    /** What is still open: the total less what was paid, never below zero. */
    fun outstanding(): Money = if (paid.amount >= total.amount) Money.zero(total.currency) else total.minus(paid)
}

/** billing-service did not answer (timeout, refusal or error): the report marks its amount sections `partial`. */
class BillingUnavailableException(
    cause: Throwable? = null,
) : RuntimeException("billing-service is unavailable", cause)

/** One client group's time in a currency, valued by work-service at the rates of the day it was logged (AF24). [cost] is null for a caller without `firm.manage`. */
data class TimeValueLine(
    val clientId: UUID?,
    val currency: Currency,
    val billableMinutes: Long,
    val billedMinutes: Long,
    val unratedMinutes: Long,
    val billableValue: java.math.BigDecimal,
    val billedValue: java.math.BigDecimal,
    val wipValue: java.math.BigDecimal,
    val cost: java.math.BigDecimal?,
    val costedMinutes: Long?,
)

/**
 * The value of logged time per client group, read from work-service (`GET /v1/time-values`, `report.read`) with the caller's
 * token, so work-service decides who sees client groups and costs. Events carry no amounts (owner decision, 2026-12-11).
 * Null when the firm has time tracking off (work-service answers 404): the reports then have no fee values.
 */
fun interface TimeValues {
    /** The period's values, null while `firm.time_tracking` is off; throws [TimeValuesUnavailableException] when work-service does not answer. */
    fun values(
        from: java.time.LocalDate,
        to: java.time.LocalDate,
        bearerToken: String?,
    ): List<TimeValueLine>?
}

/** work-service did not answer in time or refused: the profitability report marks its `values` section `partial`. */
class TimeValuesUnavailableException(
    cause: Throwable? = null,
) : RuntimeException("work-service is unavailable", cause)
