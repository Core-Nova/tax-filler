package bg.taxfiller.identity.model

import java.time.Duration
import java.time.Instant

/**
 * V17: how long an account may stay unused before it is deleted ([periodDays]), how long before that the e-mail warns
 * ([warningDays]) and how many accounts one run warns or deletes at most ([batchSize]). The days are the owner's choice
 * (proposals: 730 and 30, configuration `taxfiller.identity.inactive-account.*`); the warning must leave time, so it is
 * shorter than the period.
 */
data class InactivityPurgeSettings(
    val periodDays: Long = 730,
    val warningDays: Long = 30,
    val batchSize: Int = 100,
) {
    init {
        require(periodDays > 0) { "inactive-account.period-days must be positive" }
        require(warningDays in 1 until periodDays) { "inactive-account.warning-days must be at least 1 and less than period-days" }
        require(batchSize > 0) { "inactive-account.batch-size must be positive" }
    }

    val period: Duration get() = Duration.ofDays(periodDays)

    val warning: Duration get() = Duration.ofDays(warningDays)

    /** An account last active at or before this time is due for its warning at [now]. */
    fun warnFrom(now: Instant): Instant = now.minus(period).plus(warning)

    /** An account last active at or before this time has been unused for the whole period at [now]. */
    fun cutoff(now: Instant): Instant = now.minus(period)

    /**
     * The earliest deletion named in a warning sent at [now] to an account last active at [lastActivity]: never before the
     * whole period has passed and never sooner than [warningDays] after the e-mail (a job that was off catches up late).
     */
    fun deleteAfter(
        now: Instant,
        lastActivity: Instant,
    ): Instant = maxOf(now.plus(warning), lastActivity.plus(period))
}

/** What one run of the purge did; counts only. */
data class InactivityRun(
    val cancelled: Int,
    val warned: Int,
    val deleted: Int,
    val skipped: Int,
)

/** What became of one account the run looked at; the metric's `outcome` tag. */
enum class PurgeOutcome(
    val tag: String,
) {
    WARNED("warned"),
    CANCELLED("cancelled"),
    DELETED("deleted"),

    /** The erasure refused (409 `workspace_holds_clients`, `last_partner`, `already_deleted`) after the account was chosen. */
    SKIPPED("skipped"),

    /** The database or the outbox could not be written; the next run tries again. */
    FAILED("failed"),
}

/**
 * Why an account unused for the whole period is never purged (the metric's `reason` tag): staff accounts, members of a
 * firm, owners whose workspace still holds unclaimed clients, accounts without a verified address (nobody can be warned)
 * and accounts staff locked.
 */
enum class PurgeHold(
    val tag: String,
) {
    STAFF("staff"),
    FIRM_MEMBER("firm_member"),
    WORKSPACE_CLIENTS("workspace_clients"),
    UNVERIFIED("unverified"),
    LOCKED("locked"),
}
