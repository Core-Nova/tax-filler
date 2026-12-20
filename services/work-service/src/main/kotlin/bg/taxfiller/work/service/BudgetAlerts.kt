package bg.taxfiller.work.service

import bg.taxfiller.messaging.RecipientAudience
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
 * The money budget (`budgetAmount`, priced time) follows the same path with its own sent list, so 80 per cent of hours and 80 per
 * cent of money each alert once.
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
        val budget =
            job.data
                .path(BUDGET_HOURS)
                .takeIf { it.isNumber }
                ?.decimalValue()
        alert(caller, job, budget, spentHours, false)
    }

    /**
     * The same for money: [priced] is the job's billable time at its rates (`time_value`, in the currency of the budget)
     * against `budgetAmount`. A budget in another currency than the priced rows is never compared.
     */
    fun checkValue(
        caller: Caller,
        job: StoredRecord,
        priced: BigDecimal,
    ) {
        val budget = budgetAmountOf(job)?.second
        alert(caller, job, budget, priced, true)
    }

    private fun alert(
        caller: Caller,
        job: StoredRecord,
        budget: BigDecimal?,
        spent: BigDecimal,
        amount: Boolean,
    ) {
        if (!flags.enabled(FeatureFlags.REPORTS, caller.firmId.toString(), emptySet())) return
        if (budget == null || budget.signum() <= 0) return
        val reached = percents.filter { spent.multiply(HUNDRED) >= budget.multiply(BigDecimal.valueOf(it.toLong())) }
        val top = reached.filter { sent.markSent(caller.firmId, job.id, it, clock.instant(), amount) }.maxOrNull() ?: return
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
        events.notifyRequested(caller.eventActorId, NotifyCommand(caller.firmId, key, recipients, refs, RecipientAudience.MEMBER))
    }

    companion object {
        /** A job's money budget as (currency, amount), or null when it has none. */
        fun budgetAmountOf(job: StoredRecord): Pair<String, BigDecimal>? {
            val node = job.data.path(BUDGET_AMOUNT)
            if (!node.isObject) return null
            val amount = node.path("amount").asText("").toBigDecimalOrNull() ?: return null
            return node.path("currency").asText("") to amount
        }

        const val WARNING = "work.budget.warning"
        const val EXCEEDED = "work.budget.exceeded"
        private const val BUDGET_HOURS = "budgetHours"
        private const val BUDGET_AMOUNT = "budgetAmount"
        private const val HUNDRED_PERCENT = 100
        private val HUNDRED: BigDecimal = BigDecimal.valueOf(HUNDRED_PERCENT.toLong())
    }
}
