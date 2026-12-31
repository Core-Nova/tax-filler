package bg.taxfiller.practice.model

import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * The arithmetic of a consumer's right of withdrawal (V44), pure so it is tested alone; the same reading of the law as
 * billing-service's `WithdrawalMath` for paid plans, all of it `[verify]`: the period ends at the end of the last day,
 * counted in calendar days of the zone after the day the contract was made (ЗЗП чл. 50); after an early start the person
 * pays the part of the agreed price that matches what was done until the statement arrived (чл. 55, ал. 5), half up to cents.
 */
object ConsumerMath {
    private const val CENTS = 2
    private val HUNDRED = BigDecimal(100)

    /** The instant the withdrawal period of a contract made at [concludedAt] ends (exclusive). */
    fun periodEnd(
        concludedAt: Instant,
        days: Long,
        zone: ZoneId,
    ): Instant =
        concludedAt
            .atZone(zone)
            .toLocalDate()
            .plusDays(days + 1)
            .atStartOfDay(zone)
            .toInstant()

    /** The last day a statement is in time, for the period that ends at [periodEnd]. */
    fun lastDay(
        periodEnd: Instant,
        zone: ZoneId,
    ): LocalDate = LocalDate.ofInstant(periodEnd.minusNanos(1), zone)

    /** [net] with VAT at [ratePercent]; the net itself when no VAT is charged. */
    fun gross(
        net: BigDecimal,
        ratePercent: BigDecimal?,
    ): BigDecimal {
        val vat = if (ratePercent == null) BigDecimal.ZERO else net.multiply(ratePercent).divide(HUNDRED, CENTS, RoundingMode.HALF_UP)
        return (net + vat).setScale(CENTS, RoundingMode.HALF_UP)
    }

    /** The part of [price] for the time from [start] until [at], of the term that ends at [end]; never above the price. */
    fun forTime(
        price: BigDecimal,
        start: Instant,
        end: Instant,
        at: Instant,
    ): BigDecimal {
        val whole = price.setScale(CENTS, RoundingMode.HALF_UP)
        if (!at.isAfter(start)) return BigDecimal.ZERO.setScale(CENTS)
        if (!at.isBefore(end)) return whole
        val served = BigDecimal.valueOf(Duration.between(start, at).seconds)
        return whole.multiply(served).divide(BigDecimal.valueOf(Duration.between(start, end).seconds), CENTS, RoundingMode.HALF_UP)
    }

    /** The part of [price] for [percent] of the work done (0 to 100). */
    fun forWork(
        price: BigDecimal,
        percent: BigDecimal,
    ): BigDecimal = price.multiply(percent).divide(HUNDRED, CENTS, RoundingMode.HALF_UP)
}
