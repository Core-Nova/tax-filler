package bg.taxfiller.filing.service

import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.filing.model.PlanPerformanceDue
import bg.taxfiller.filing.model.PlanPerformanceRecorder
import bg.taxfiller.filing.model.PlanPerformanceSettings
import bg.taxfiller.filing.model.PlanPerformanceUnavailableException
import bg.taxfiller.filing.model.PreparedReturn
import bg.taxfiller.filing.model.PreparedReturns
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.PlanPerformanceDueRepository
import bg.taxfiller.messaging.DeliveryFailure
import bg.taxfiller.messaging.DeliveryFailureReporter
import bg.taxfiller.messaging.DeliveryFailures
import org.slf4j.LoggerFactory
import org.springframework.dao.DataAccessException
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.temporal.ChronoUnit
import kotlin.math.min

/**
 * V40: a return moved to `prepared` is recorded in `plan_performance_due` in the same transaction, with the flag
 * `billing.plan_performance` on for its taxpayer (targeting key: the taxpayer id, as for every per-person flag here).
 * The account is the case's taxpayer: a person's paid plan belongs to their own account (a workspace's managed taxpayer
 * has none, and billing answers with nothing marked).
 */
class FlaggedPreparedReturns(
    private val flags: FeatureFlags,
    private val due: PlanPerformanceDueRepository,
) : PreparedReturns {
    override fun prepared(
        case: TaxCase,
        at: Instant,
    ) {
        if (!flags.enabled(FeatureFlags.PLAN_PERFORMANCE, case.taxpayerId.toString())) return
        // stored to the microsecond, so the guard on prepared_at compares the value it wrote
        due.upsert(case.id, PreparedReturn(case.taxpayerId, case.taxYear, case.country, at.truncatedTo(ChronoUnit.MICROS)))
    }
}

/**
 * V40: tells billing-service about the prepared returns in `plan_performance_due`, after the move to `prepared`
 * committed and outside any transaction of the taxpayer's, so billing being slow or down never fails or delays a
 * preparation. A row is claimed with a lease, sent, and closed as `sent` (billing answered; it marked 0 or more plans),
 * `not_taken` (billing answered with a 4xx that sending again would not change: its flag off for the account, a refused
 * body) or, after [PlanPerformanceSettings.maxAttempts] failures, `gave_up`. A failure (billing down, no token, no client
 * configured) is retried after `base * 2^attempts`, capped, and the pass stops, as billing is most likely away. billing
 * keeps the first mark of each purchase, so a row sent twice changes nothing. Logs and reports codes and counts, never
 * an id of a person.
 */
class PlanPerformanceSender(
    private val due: PlanPerformanceDueRepository,
    private val billing: PlanPerformanceRecorder,
    private val clock: Clock,
    private val settings: PlanPerformanceSettings,
    private val failures: DeliveryFailureReporter = DeliveryFailures,
) {
    private val log = LoggerFactory.getLogger(PlanPerformanceSender::class.java)

    /** One pass; returns how many rows billing answered. Never throws, so a scheduler keeps calling it. */
    fun runOnce(): Int =
        try {
            val answered = sendDue()
            due.purgeDoneBefore(clock.instant().minus(Duration.ofDays(settings.retentionDays)))
            answered
        } catch (e: DataAccessException) {
            log.warn("plan performance pass failed error={}", e.javaClass.simpleName)
            0
        }

    private fun sendDue(): Int {
        val now = clock.instant()
        var answered = 0
        for (row in due.claimDue(now, now.plus(LEASE), settings.batchSize)) {
            val failure = send(row)
            when {
                failure == null -> answered++
                !failure.retryable -> {
                    close(row, OUTCOME_NOT_TAKEN, failure)
                    answered++
                }
                row.attempts + 1 >= settings.maxAttempts -> close(row, OUTCOME_GAVE_UP, failure)
                else -> {
                    retryLater(row, failure)
                    break
                }
            }
        }
        return answered
    }

    /** Sends [row]; null when billing answered (the row is closed as `sent`), else why it could not. */
    private fun send(row: PlanPerformanceDue): PlanPerformanceUnavailableException? =
        try {
            val marked = billing.markCovering(row.prepared)
            due.markDone(row, clock.instant(), OUTCOME_SENT)
            log.info("plan performance sent marked={}", marked)
            null
        } catch (e: PlanPerformanceUnavailableException) {
            e
        }

    private fun close(
        row: PlanPerformanceDue,
        outcome: String,
        failure: PlanPerformanceUnavailableException,
    ) {
        due.markDone(row, clock.instant(), outcome)
        // not_taken is an answer (billing's flag off for the account, mostly), not an error to track
        if (outcome == OUTCOME_GAVE_UP) failures.failed(failure, DeliveryFailure(SOURCE, NAME, outcome, row.attempts + 1L))
        log.warn("plan performance closed outcome={} attempts={} code={}", outcome, row.attempts + 1, failure.code)
    }

    private fun retryLater(
        row: PlanPerformanceDue,
        failure: PlanPerformanceUnavailableException,
    ) {
        due.markFailed(row, clock.instant().plus(backoff(row.attempts)))
        failures.failed(failure, DeliveryFailure(SOURCE, NAME, RETRY, row.attempts + 1L))
        log.warn("plan performance not sent attempts={} code={}", row.attempts + 1, failure.code)
    }

    /** `base * 2^attempts`, never above the cap. */
    fun backoff(attempts: Int): Duration {
        val factor = 1L shl min(attempts, MAX_SHIFT)
        return Duration.ofSeconds(min(settings.baseBackoffSeconds * factor, settings.maxBackoffSeconds))
    }

    companion object {
        const val OUTCOME_SENT = "sent"
        const val OUTCOME_NOT_TAKEN = "not_taken"
        const val OUTCOME_GAVE_UP = "gave_up"
        private const val MAX_SHIFT = 20
        private const val SOURCE = "outbox"
        private const val NAME = "plan-performance"
        private const val RETRY = "retry"

        /** How long a claimed row is skipped by other replicas while this one calls billing (calls time out sooner). */
        private val LEASE: Duration = Duration.ofMinutes(2)
    }
}
