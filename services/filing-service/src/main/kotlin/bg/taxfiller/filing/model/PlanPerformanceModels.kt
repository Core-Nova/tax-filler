package bg.taxfiller.filing.model

import java.util.UUID

// V37: billing-service's paid plans. filing-service is the service that knows when what a plan covers is delivered; the
// port and its adapter exist, the trigger in the case flow is a later item.

/** Tells billing-service that a person's paid plan was performed in full; true when that ended the right of withdrawal. */
fun interface PlanPerformanceRecorder {
    fun markPerformed(
        accountId: UUID,
        purchaseId: UUID,
    ): Boolean
}

/** billing-service could not be told (no client configured, no token, or the call failed); [code] says why, no data. */
class PlanPerformanceUnavailableException(
    val code: String,
    cause: Throwable? = null,
) : RuntimeException(code, cause)
