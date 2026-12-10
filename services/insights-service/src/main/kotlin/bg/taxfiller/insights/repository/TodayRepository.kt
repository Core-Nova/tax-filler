package bg.taxfiller.insights.repository

import bg.taxfiller.insights.entity.TodayCountsRow
import bg.taxfiller.insights.model.TodayQuery
import java.util.UUID

/** Reads the counts of one member's day, filtered by the caller's access. Callers bind the firm first. */
interface TodayRepository {
    fun counts(query: TodayQuery): TodayCountsRow

    /** Whether [memberId] (account id) is known as an active member of [firmId], from identity's events or their work. */
    fun isMember(
        firmId: UUID,
        memberId: String,
    ): Boolean
}
