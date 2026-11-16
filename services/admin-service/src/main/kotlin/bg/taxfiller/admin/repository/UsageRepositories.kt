package bg.taxfiller.admin.repository

import bg.taxfiller.admin.entity.DailyTotalEntity
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** Adds to a daily counter; concurrent adds do not lose counts. */
interface UsageCounterWriter {
    fun add(
        day: LocalDate,
        metric: String,
        taxYear: Int?,
        amount: Long,
    )
}

/** Reads counters summed over tax years. */
interface UsageCounterReader {
    /** Days from..to inclusive. With [taxYear], rows of other years are left out; rows without a year stay. */
    fun between(
        from: LocalDate,
        to: LocalDate,
        taxYear: Int?,
    ): List<DailyTotalEntity>
}

/** Which events were counted already. */
interface ProcessedEventStore {
    /** True the first time [eventId] is seen, false when it was counted before. */
    fun markSeen(
        eventId: UUID,
        seenAt: Instant,
    ): Boolean

    /** Deletes ids seen before [cutoff]; returns how many. */
    fun purgeBefore(cutoff: Instant): Int
}
