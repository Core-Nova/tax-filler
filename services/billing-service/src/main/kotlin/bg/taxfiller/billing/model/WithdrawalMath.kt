package bg.taxfiller.billing.model

import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Duration
import java.time.Instant

/**
 * The withdrawal arithmetic (V14), pure so it is tested alone. All three rules are `[verify]` against ЗЗП and are the
 * engineering reading of the terms of service 7.3 and 7.4 until a lawyer confirms them:
 * - the period ends at the end of the [WithdrawalTerms.periodDays]th day after the day the contract was made, in the
 *   terms' zone (ЗЗП чл. 50: 14 days from the day the service contract is concluded);
 * - without an express request to start early the service starts only when the period has ended, so a withdrawal
 *   refunds the whole price;
 * - with the request (and the acknowledgement) the service starts at once, and a withdrawal refunds the price less
 *   the part that matches the time served until the statement arrived, out of the plan's term (ЗЗП чл. 55, ал. 5),
 *   rounded half up to cents and never below 0.
 */
object WithdrawalMath {
    private const val CENTS = 2
    private const val SECONDS_PER_DAY = 86_400L

    /** The instant the withdrawal period of a contract made at [concludedAt] ends (exclusive). */
    fun periodEnd(
        concludedAt: Instant,
        terms: WithdrawalTerms,
    ): Instant =
        concludedAt
            .atZone(terms.zone)
            .toLocalDate()
            .plusDays(terms.periodDays + 1)
            .atStartOfDay(terms.zone)
            .toInstant()

    /** Whether a statement arriving at [at] is within the period that ends at [periodEnd]. */
    fun withinPeriod(
        at: Instant,
        periodEnd: Instant,
    ): Boolean = at.isBefore(periodEnd)

    /** The refund of [price] for a statement received at [at] when the service started at [serviceStartsAt] for a term of [termDays]. */
    fun refund(
        price: BigDecimal,
        serviceStartsAt: Instant,
        at: Instant,
        termDays: Long,
    ): BigDecimal {
        val whole = price.setScale(CENTS, RoundingMode.HALF_UP)
        if (!at.isAfter(serviceStartsAt) || termDays <= 0) return whole
        val served = Duration.between(serviceStartsAt, at).seconds.coerceAtMost(termDays * SECONDS_PER_DAY)
        val term = BigDecimal.valueOf(termDays * SECONDS_PER_DAY)
        val used = whole.multiply(BigDecimal.valueOf(served)).divide(term, CENTS, RoundingMode.HALF_UP)
        return whole.subtract(used).max(BigDecimal.ZERO.setScale(CENTS))
    }
}
