package bg.taxfiller.billing.model

import java.time.Duration
import java.time.Instant

/** Who asked for a reminder: a member by hand, or the system (no sweep sends reminders today). */
object ReminderSources {
    const val MANUAL = "manual"
    const val AUTOMATIC = "automatic"
}

/**
 * How often one invoice may be reminded of: at least [minInterval] after the last reminder and at most [maxPerPeriod]
 * reminders in any rolling [period] (`taxfiller.billing.reminders`).
 */
data class ReminderPolicy(
    val minInterval: Duration,
    val maxPerPeriod: Int,
    val period: Duration,
) {
    init {
        require(!minInterval.isNegative && !minInterval.isZero) { "the reminder interval must be above zero" }
        require(maxPerPeriod >= 1) { "the reminder cap must be at least 1" }
        require(period >= minInterval) { "the reminder period must not be shorter than the interval" }
    }

    /**
     * The wait that applies to a reminder at [now], or null when one is allowed. [sent] are the times of the reminders
     * of the invoice in the last [period] before [now], newest first.
     */
    fun wait(
        sent: List<Instant>,
        now: Instant,
    ): ReminderWait? {
        val afterInterval = sent.firstOrNull()?.plus(minInterval)
        // the cap-th newest reminder leaves the rolling period at its time plus the period
        val afterCap = sent.getOrNull(maxPerPeriod - 1)?.plus(period)
        val binding =
            when {
                afterCap != null && (afterInterval == null || afterCap >= afterInterval) -> ReminderWait(afterCap, ReminderWait.CAP)
                afterInterval != null -> ReminderWait(afterInterval, ReminderWait.INTERVAL)
                else -> null
            }
        return binding?.takeIf { it.allowedAt.isAfter(now) }
    }
}

/** Why a reminder is refused ([reason]: `interval` or `cap`) and when the next one is allowed. */
data class ReminderWait(
    val allowedAt: Instant,
    val reason: String,
) {
    companion object {
        const val INTERVAL = "interval"
        const val CAP = "cap"
    }
}
