package bg.taxfiller.admin.entity

import java.time.LocalDate

/** One day of one metric summed over tax years (a row of `daily_counter` grouped). */
data class DailyTotalEntity(
    val day: LocalDate,
    val metric: String,
    val count: Long,
)
