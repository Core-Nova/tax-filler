package bg.taxfiller.common

import java.math.BigDecimal
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.TemporalAdjusters

/** One absence of a member: the days from [from] to [to], both included. */
data class AbsenceDays(
    val from: LocalDate,
    val to: LocalDate,
)

/** One member's ISO week: hours available after absences, hours absent and hours planned. */
data class WeekHours(
    val capacityHours: BigDecimal,
    val absenceHours: BigDecimal,
    val plannedHours: BigDecimal,
)

/**
 * The firm workspace's capacity formula (work-service's `/v1/capacity`, insights-service's planner and workload
 * report): a member works Monday to Friday, [hoursPerDay] a day (public holidays are not known), less the working days
 * of their absences; planned is what is left of the budgets (`budgetHours` - `spentHours`, never below zero; no budget
 * plans nothing) of their open jobs due that week. One place, so the two services can never disagree.
 */
object WeekCapacity {
    const val WORKDAYS = 5L
    const val DAYS_IN_WEEK = 7L

    /** The Monday of [day]'s ISO week. */
    fun mondayOf(day: LocalDate): LocalDate = day.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))

    /** The week starting [monday]: capacity and absence from [absences], planned from [hoursLeft] (already summed). */
    fun of(
        monday: LocalDate,
        hoursPerDay: BigDecimal,
        absences: List<AbsenceDays>,
        hoursLeft: BigDecimal,
    ): WeekHours {
        val available = available(monday, monday.plusDays(WORKDAYS - 1), hoursPerDay, absences)
        return WeekHours(available.capacityHours, available.absenceHours, hoursLeft)
    }

    /**
     * The working hours from [from] to [to] (both included): [hoursPerDay] on each Monday to Friday, less the days of
     * [absences] (the same rule as [of], for any period: utilisation reports).
     */
    fun available(
        from: LocalDate,
        to: LocalDate,
        hoursPerDay: BigDecimal,
        absences: List<AbsenceDays>,
    ): WeekHours {
        val workdays =
            generateSequence(from) { it.plusDays(1) }
                .takeWhile { !it.isAfter(to) }
                .filter { it.dayOfWeek != DayOfWeek.SATURDAY && it.dayOfWeek != DayOfWeek.SUNDAY }
                .toList()
        val absent = workdays.count { day -> absences.any { !day.isBefore(it.from) && !day.isAfter(it.to) } }
        val absence = hoursPerDay.multiply(BigDecimal.valueOf(absent.toLong()))
        val capacity = hoursPerDay.multiply(BigDecimal.valueOf(workdays.size.toLong())).subtract(absence)
        return WeekHours(capacity, absence, BigDecimal.ZERO)
    }

    /** A job's budget not yet spent, never below zero; no budget plans nothing. */
    fun hoursLeft(
        budgetHours: BigDecimal?,
        spentHours: BigDecimal?,
    ): BigDecimal {
        val budget = budgetHours ?: return BigDecimal.ZERO
        return budget.subtract(spentHours ?: BigDecimal.ZERO).max(BigDecimal.ZERO)
    }
}
