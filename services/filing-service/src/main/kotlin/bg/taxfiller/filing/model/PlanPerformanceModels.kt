package bg.taxfiller.filing.model

import java.time.Instant
import java.util.UUID

// V37, V40: billing-service's paid plans. filing-service is the service that knows when what a plan covers is delivered:
// a plan is performed in full once the return it covers is prepared (V40 [assumption], the move to `prepared`).

/**
 * A return of [accountId] (the case's taxpayer, whose account bought any plan) for [taxYear] in [country] reached
 * `prepared` at [preparedAt]. Ids and dates only.
 */
data class PreparedReturn(
    val accountId: UUID,
    val taxYear: Int,
    val country: String,
    val preparedAt: Instant,
)

/** Tells billing-service that a person's paid plan was performed in full. */
interface PlanPerformanceRecorder {
    /** Marks purchase [purchaseId] of [accountId] performed (V37); true when that ended the right of withdrawal. */
    fun markPerformed(
        accountId: UUID,
        purchaseId: UUID,
    ): Boolean

    /**
     * V40: says [prepared] happened; billing marks the account's purchases that cover it. Returns how many were marked
     * (0, the normal case: most accounts have no plan).
     */
    fun markCovering(prepared: PreparedReturn): Int
}

/**
 * billing-service could not be told (no client configured, no token, or the call failed); [code] says why, no data.
 * [retryable] is false when billing answered that it will not take the call (a 4xx other than 401, 403 and 429: its
 * flag off for the account, a refused body), so sending it again would not change the answer.
 */
class PlanPerformanceUnavailableException(
    val code: String,
    cause: Throwable? = null,
    val retryable: Boolean = true,
) : RuntimeException(code, cause)

/**
 * The record that a prepared return is still to be told to billing-service (`plan_performance_due`, V40): written in
 * the transaction of the move to `prepared`, sent after it commits and retried until billing answers.
 */
data class PlanPerformanceDue(
    val caseId: UUID,
    val prepared: PreparedReturn,
    val attempts: Int,
)

/** How the sender of [PlanPerformanceDue] records batches, backs off and gives up (`taxfiller.filing.plan-performance`). */
data class PlanPerformanceSettings(
    val batchSize: Int = 20,
    val baseBackoffSeconds: Long = 30,
    val maxBackoffSeconds: Long = 3600,
    /** After this many failed attempts the record is closed as `gave_up` (reported in the log and to error tracking). */
    val maxAttempts: Int = 72,
    val retentionDays: Long = 30,
)

/** V40: records that a return was prepared, for billing-service's paid plans (behind `billing.plan_performance`). */
fun interface PreparedReturns {
    /** Called in the transaction of the move to `prepared`; writes nothing with the flag off for the taxpayer. */
    fun prepared(
        case: TaxCase,
        at: Instant,
    )
}
