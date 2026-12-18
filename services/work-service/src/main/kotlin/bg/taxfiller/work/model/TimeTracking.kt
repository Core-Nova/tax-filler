package bg.taxfiller.work.model

import java.math.BigDecimal
import java.time.Instant
import java.util.UUID

/** How a timer's time is rounded to the firm's step: [UP] to the next step, [NEAREST] to the closest one. */
enum class TimeRoundingMode(
    val key: String,
) {
    UP("up"),
    NEAREST("nearest"),
    ;

    companion object {
        fun of(key: String?): TimeRoundingMode? = entries.firstOrNull { it.key == key }
    }
}

/** The firm's rounding rule of a timer's time (AF24): [minutes] is one of [STEPS]; 1 is no rounding. */
data class TimeRounding(
    val minutes: Int = 1,
    val mode: TimeRoundingMode = TimeRoundingMode.UP,
) {
    /**
     * The minutes to log for [seconds] run: rounded to the step by [mode], at least one step (a started timer is never
     * worth nothing) and at most a day (the most an entry holds). 0 seconds give 0: nothing to log.
     */
    fun minutesOf(seconds: Long): Int {
        if (seconds <= 0) return 0
        val step = minutes.toLong()
        val stepSeconds = step * SECONDS_PER_MINUTE
        val steps =
            when (mode) {
                TimeRoundingMode.UP -> (seconds + stepSeconds - 1) / stepSeconds
                TimeRoundingMode.NEAREST -> (seconds + stepSeconds / 2) / stepSeconds
            }
        return (maxOf(steps, 1) * step).coerceAtMost(MAX_ENTRY_MINUTES.toLong()).toInt()
    }

    companion object {
        val STEPS = setOf(1, 5, 6, 10, 15, 30, 60)
        const val MAX_ENTRY_MINUTES = 1440
        private const val SECONDS_PER_MINUTE = 60L
    }
}

/** A member's running (or paused) timer: what it is on, whether the time is billable and how long it has run. */
data class RunningTimer(
    val memberSub: String,
    val jobId: UUID?,
    val taskId: UUID?,
    val clientId: UUID?,
    val billable: Boolean,
    val startedAt: Instant,
    val segmentStartedAt: Instant?,
    val accumulatedSeconds: Long,
) {
    val paused: Boolean get() = segmentStartedAt == null

    /** Seconds the timer has run at [now]: what ran before this segment plus this segment so far. */
    fun elapsedSeconds(now: Instant): Long =
        accumulatedSeconds + (segmentStartedAt?.let { maxOf(0L, now.epochSecond - it.epochSecond) } ?: 0L)

    fun sameTarget(
        job: UUID?,
        task: UUID?,
    ): Boolean = jobId == job && taskId == task
}

/** The rates of one member: billable per hour, and the internal cost per hour (read and set with `firm.manage` only). */
data class MemberRates(
    val billableRate: BigDecimal?,
    val costRate: BigDecimal?,
)

/** A service's billable rate per hour and whether time on its jobs is billable unless the entry says otherwise. */
data class ServiceRates(
    val billableRate: BigDecimal?,
    val billable: Boolean?,
)

/** Everything the firm set for time tracking (AF24): [members] by account id, [services] by service key. */
data class RateCards(
    val rounding: TimeRounding,
    val members: Map<String, MemberRates>,
    val services: Map<String, ServiceRates>,
)

/** One time entry's value row: its minutes, whether billable, the rates of the day and the currency of its date. */
data class TimeValueRow(
    val entryId: UUID,
    val memberSub: String,
    val clientId: UUID?,
    val jobId: UUID?,
    val workDate: java.time.LocalDate,
    val minutes: Int,
    val billable: Boolean,
    val billableRate: BigDecimal?,
    val costRate: BigDecimal?,
    val currency: String,
)

/** What a client group's time is worth in a period and currency (AF24); [cost] and [costedMinutes] only for `firm.manage`. */
data class ClientTimeValue(
    val clientId: UUID?,
    val currency: String,
    val billableMinutes: Long,
    val billedMinutes: Long,
    val unratedMinutes: Long,
    val billableValue: BigDecimal,
    val billedValue: BigDecimal,
    val wipValue: BigDecimal,
    val cost: BigDecimal,
    val costedMinutes: Long,
)
