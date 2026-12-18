package bg.taxfiller.work.entity

import java.time.Instant
import java.util.UUID

/** One row of `recurring_job` (AF08): generation made [jobId] for [period] of [engagementId] from [templateId] [at]. */
data class RecurringJobRow(
    val firmId: UUID,
    val templateId: UUID,
    val engagementId: UUID,
    val period: String,
    val jobId: UUID,
    val at: Instant,
)
