package bg.taxfiller.work.model

import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.UUID

/** A deadline somebody is told about (TX30): the record, its date, and the job and client group it belongs to, if any. */
data class AlertedDeadline(
    val id: UUID,
    val due: LocalDate,
    val jobId: UUID?,
    val clientId: UUID?,
)

/**
 * When a firm hears of an open deadline: once at each of [days] before the date and once after it passed, for at most
 * [overdueDays] days back (older ones were there before the reminders were switched on).
 */
data class DeadlineSteps(
    val days: List<Int> = listOf(7, 1),
    val overdueDays: Int = 14,
) {
    init {
        require(days.isNotEmpty() && days.all { it in 0..MAX_DAYS }) { "days before a deadline are 0 to $MAX_DAYS" }
    }

    fun from(today: LocalDate): LocalDate = today.minusDays(overdueDays.toLong())

    fun until(today: LocalDate): LocalDate = today.plusDays(days.max().toLong())

    /** The steps a deadline of [due] has reached [today]; one that passed has only [PASSED]. */
    fun reached(
        due: LocalDate,
        today: LocalDate,
    ): List<Int> {
        val left = ChronoUnit.DAYS.between(today, due)
        return if (left < 0) listOf(PASSED) else days.filter { left <= it }
    }

    companion object {
        /** The step of a deadline whose date passed while it was still open. */
        const val PASSED = -1
        const val MAX_DAYS = 60
    }
}
