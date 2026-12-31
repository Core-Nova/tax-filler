package bg.taxfiller.identity.model

import java.time.Duration
import java.time.Instant

/**
 * V49 (review L2-14): how long an account may exist without a confirmed address ([periodDays], the owner's choice, proposal
 * 30) and how many one run deletes at most ([batchSize]); `taxfiller.identity.unconfirmed-account.*`.
 */
data class UnconfirmedPurgeSettings(
    val periodDays: Long = 30,
    val batchSize: Int = 100,
) {
    init {
        // a confirmation link lives 24 hours: a shorter period would race with the first e-mail
        require(periodDays >= 2) { "unconfirmed-account.period-days must be at least 2" }
        require(batchSize > 0) { "unconfirmed-account.batch-size must be positive" }
    }

    /** An account made at or before this time has had the whole period at [now]. */
    fun cutoff(now: Instant): Instant = now.minus(Duration.ofDays(periodDays))
}

/** What one run did; counts only. */
data class UnconfirmedRun(
    val deleted: Int,
    val skipped: Int,
)
