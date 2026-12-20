package bg.taxfiller.filing.model

import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * V17: how long a taxpayer's own unfinished return may stay unchanged before it is deleted ([periodDays]), how long before
 * that the warning goes ([warningDays]), at most how many returns one run warns or deletes ([batchSize]) and which
 * statuses count as unfinished ([statuses]). The days are the owner's choice (proposals: 365 and 30, configuration
 * `taxfiller.filing.draft.*`).
 */
data class DraftPurgeSettings(
    val periodDays: Long = 365,
    val warningDays: Long = 30,
    val batchSize: Int = 100,
    val statuses: List<String> = DEFAULT_STATUSES,
) {
    init {
        require(periodDays > 0) { "draft.period-days must be positive" }
        require(warningDays in 1 until periodDays) { "draft.warning-days must be at least 1 and less than period-days" }
        require(batchSize > 0) { "draft.batch-size must be positive" }
        require(statuses.isNotEmpty() && statuses.all { it in PURGEABLE }) { "draft.statuses must be pre-filed statuses" }
    }

    val period: Duration get() = Duration.ofDays(periodDays)

    val warning: Duration get() = Duration.ofDays(warningDays)

    /** A return last changed at or before this time is due for its warning at [now]. */
    fun warnFrom(now: Instant): Instant = now.minus(period).plus(warning)

    /** A return last changed at or before this time has been unchanged for the whole period at [now]. */
    fun cutoff(now: Instant): Instant = now.minus(period)

    /** The earliest deletion named in a warning sent at [now]: never before the period, never sooner than [warningDays]. */
    fun deleteAfter(
        now: Instant,
        lastChange: Instant,
    ): Instant = maxOf(now.plus(warning), lastChange.plus(period))

    companion object {
        /**
         * Unfinished by default: being answered, waiting for review, or given up. A prepared or approved return is left
         * alone unless the owner adds those statuses: the person may have filed it with the NRA and kept only this copy.
         */
        val DEFAULT_STATUSES: List<String> =
            listOf(CaseStatus.IN_PROGRESS.wire, CaseStatus.READY_FOR_REVIEW.wire, CaseStatus.ABANDONED.wire)

        /** Never a return being filed or filed (`filing`, `filed`, `closed`, `correcting`). */
        val PURGEABLE: Set<String> =
            setOf(
                CaseStatus.IN_PROGRESS.wire,
                CaseStatus.READY_FOR_REVIEW.wire,
                CaseStatus.PREPARED.wire,
                CaseStatus.AWAITING_CLIENT_APPROVAL.wire,
                CaseStatus.APPROVED.wire,
                CaseStatus.ABANDONED.wire,
            )
    }
}

/** A taxpayer's own unfinished return that has not changed for a while: ids, the year and the time of its last change. */
data class StaleDraft(
    val caseId: UUID,
    val taxpayerId: UUID,
    val taxYear: Int,
    val lastChange: Instant,
)

/** What one run of the draft purge did; counts only. */
data class DraftRun(
    val cancelled: Int,
    val warned: Int,
    val deleted: Int,
    val failed: Int,
)

/** What became of one return the run looked at; the metric's `outcome` tag. */
enum class DraftOutcome(
    val tag: String,
) {
    WARNED("warned"),
    CANCELLED("cancelled"),
    DELETED("deleted"),

    /** Another replica holds it, or it changed since the list was read. */
    SKIPPED("skipped"),

    /** The database could not be written; the next run tries again. */
    FAILED("failed"),
}

/**
 * Payload of `case.draft_expiring` (V17): the owner's unfinished return [caseId] will be deleted from [deleteOn] unless it
 * changes; notification-service e-mails the owner (template `draft_deletion_warning`). Ids, the year and the day only.
 */
data class CaseDraftExpiring(
    val eventId: UUID,
    val occurredAt: Instant,
    val caseId: UUID,
    val taxYear: Int,
    val taxpayerId: UUID,
    val deleteOn: LocalDate,
)
