package bg.taxfiller.work.model

import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.IsoFields
import java.time.temporal.TemporalAdjusters

/** ISO weeks as the contract writes them (`2026-W49`): the week of a date, and the Monday a week starts on. */
object IsoWeeks {
    private val PATTERN = Regex("^([0-9]{4})-W([0-9]{2})$")

    fun of(date: LocalDate): String {
        val year = date.get(IsoFields.WEEK_BASED_YEAR)
        val week = date.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR)
        return "%04d-W%02d".format(year, week)
    }

    /** The Monday of [week], or 400 `invalid` on [field] when it is not a week of its year. */
    fun monday(
        week: String,
        field: String,
    ): LocalDate {
        val match = PATTERN.matchEntire(week) ?: throw ValidationFailedException(field, "invalid")
        val year = match.groupValues[1].toInt()
        val number = match.groupValues[2].toInt()
        val jan4 = LocalDate.of(year, 1, JAN_4)
        val weeks = jan4.range(IsoFields.WEEK_OF_WEEK_BASED_YEAR).maximum
        if (number < 1 || number > weeks) throw ValidationFailedException(field, "invalid")
        return jan4.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).plusWeeks(number - 1L)
    }

    /** [week] when it is a valid ISO week (else 400 on [field]), or null. */
    fun checked(
        week: String?,
        field: String,
    ): String? = week?.also { monday(it, field) }

    private const val JAN_4 = 4
}
