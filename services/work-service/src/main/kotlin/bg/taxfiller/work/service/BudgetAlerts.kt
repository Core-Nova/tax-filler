package bg.taxfiller.work.service

import bg.taxfiller.work.event.NotifyCommand
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.repository.BudgetAlertStore
import java.math.BigDecimal
import java.time.Clock

/**
 * AF36 (flag `firm.reports`): tells a job's preparer and reviewer when the hours logged reach a share of its budget hours
 * (default 80 and 100 per cent, `taxfiller.work.budget.alert-percents`). Each share alerts once per job, however many
 * entries follow; a jump past several shares sends one alert for the highest. From 100 per cent the key is
 * `work.budget.exceeded`, below it `work.budget.warning` (notification catalogue); the refs are ids and the share, never an hour figure.
 * A job is one engagement's period (one job per engagement and period), so its budget is the engagement's budget for it.
 */
class BudgetAlerts(
    private val sent: BudgetAlertStore,
    private val events: WorkEventRecorder,
    private val flags: FeatureFlags,
    private val percents: List<Int>,
    private val clock: Clock,
) {
    fun check(
        caller: Caller,
        job: StoredRecord,
        spentHours: BigDecimal,
    ) {
        if (!flags.enabled(FeatureFlags.REPORTS, caller.firmId.toString(), emptySet())) return
        val budget =
            job.data
                .path(BUDGET_HOURS)
                .takeIf { it.isNumber }
                ?.decimalValue()
        if (budget == null || budget.signum() <= 0) return
        val reached = percents.filter { spentHours.multiply(HUNDRED) >= budget.multiply(BigDecimal.valueOf(it.toLong())) }
        val top = reached.filter { sent.markSent(caller.firmId, job.id, it, clock.instant()) }.maxOrNull() ?: return
        val recipients =
            listOf(
                JobKind.PREPARER_ID,
                JobKind.REVIEWER_ID,
            ).mapNotNull {
                job.data
                    .path(it)
                    .asText(null)
                    ?.ifBlank { null }
            }.distinct()
        if (recipients.isEmpty()) return
        val key = if (top >= HUNDRED_PERCENT) EXCEEDED else WARNING
        val refs = mapOf("jobId" to job.id.toString(), "percent" to top.toString())
        events.notifyRequested(caller.eventActorId, NotifyCommand(caller.firmId, key, recipients, refs))
    }

    companion object {
        const val WARNING = "work.budget.warning"
        const val EXCEEDED = "work.budget.exceeded"
        private const val BUDGET_HOURS = "budgetHours"
        private const val HUNDRED_PERCENT = 100
        private val HUNDRED: BigDecimal = BigDecimal.valueOf(HUNDRED_PERCENT.toLong())
    }
}
