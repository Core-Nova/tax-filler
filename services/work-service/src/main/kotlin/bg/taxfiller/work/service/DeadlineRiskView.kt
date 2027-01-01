package bg.taxfiller.work.service

import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.work.dto.DeadlineData
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.PenaltyRisk
import bg.taxfiller.work.model.ValidationFailedException
import java.time.Clock

/**
 * The risk score on the deadlines a caller reads (AF42, `firm.penalty_risk`): computed when read from the pack's fine
 * copied onto the record, the due date and the status ([PenaltyRisk.score]), never stored. Flag off: nothing is added
 * and `sort=risk` is an unknown sort.
 */
class DeadlineRiskView(
    private val flags: FeatureFlags,
    private val clock: Clock,
) {
    fun checkSort(
        caller: Caller,
        sort: String?,
    ) {
        if (sort?.removePrefix("-") == RISK && !enabled(caller)) throw ValidationFailedException("sort", "unknown")
    }

    fun page(
        caller: Caller,
        page: RecordPage<DeadlineData>,
    ): RecordPage<DeadlineData> = if (enabled(caller)) page.copy(items = page.items.map(::one)) else page

    /** [envelope] with its score; the caller has read it, so the flag is not asked again for a single record. */
    fun one(envelope: RecordEnvelope<DeadlineData>): RecordEnvelope<DeadlineData> {
        val data = envelope.data
        val max = data.penaltyMax?.toBigDecimalOrNull() ?: return envelope
        val due = data.due ?: return envelope
        val score = PenaltyRisk.score(max, due, envelope.status.key, AbsenceCover.dayOf(clock.instant()))
        return envelope.copy(data = data.copy(riskScore = score.setScale(2, java.math.RoundingMode.HALF_UP).toPlainString()))
    }

    private fun enabled(caller: Caller): Boolean =
        flags.enabled(FeatureFlags.PENALTY_RISK, caller.firmId.toString(), caller.principal?.wsRoles.orEmpty())

    private companion object {
        const val RISK = "risk"
    }
}
