package bg.taxfiller.work.service

import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.ClientTimeValue
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.MemberRates
import bg.taxfiller.work.model.RateCards
import bg.taxfiller.work.model.RecordChange
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TimeEntryKind
import bg.taxfiller.work.model.TimeValueRow
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.model.WorkPermissions
import bg.taxfiller.work.repository.RateStore
import bg.taxfiller.work.repository.TimeValueStore
import bg.taxfiller.work.repository.ValueViewer
import java.time.Clock
import java.time.LocalDate
import java.util.UUID

/** What a time entry's rules ask of time tracking (AF24): the billable default of a service, and a note of every change. */
interface TimeEntryHooks {
    /** Whether an entry on a job of [serviceKey] is billable when it does not say. */
    fun billableDefault(
        firmId: UUID,
        serviceKey: String?,
    ): Boolean

    /** An entry was created, changed or deleted (inside its transaction). */
    fun saved(change: RecordChange)

    object None : TimeEntryHooks {
        override fun billableDefault(
            firmId: UUID,
            serviceKey: String?,
        ): Boolean = true

        override fun saved(change: RecordChange) = Unit
    }
}

/** What the value of time reads and writes: records (jobs, tasks), the rate cards and the value rows. */
data class TimeValueStores(
    val store: RecordStore,
    val rates: RateStore,
    val values: TimeValueStore,
)

/**
 * AF24 (flag `firm.time_tracking`): the value of time. Whenever an entry is saved its minutes are priced at the rates of
 * that moment (the member's billable rate, else the service's; the member's cost rate) and kept in `time_value`, in the
 * currency of the entry's year (the rule pack's, CY06). An edit that changes neither member nor job keeps the rates it
 * had, unless it had none; a delete takes the row away. The entry itself carries no rate, so the cost rate never travels with a
 * record every member reads. Off, nothing is kept and a service's billable default is not read.
 */
class TimeValueRecorder(
    stores: TimeValueStores,
    private val flags: FeatureFlags,
    private val currencies: CurrencyCalendar,
    private val clock: Clock,
    /** AF36: the priced time of the entry's job against its money budget. */
    private val alerts: BudgetAlerts? = null,
) : TimeEntryHooks {
    private val store = stores.store
    private val rates = stores.rates
    private val values = stores.values

    override fun billableDefault(
        firmId: UUID,
        serviceKey: String?,
    ): Boolean {
        if (serviceKey == null || !on(firmId)) return true
        return rates.cards(firmId).services[serviceKey]?.billable ?: true
    }

    override fun saved(change: RecordChange) {
        val firm = change.caller.firmId
        if (!on(firm)) return
        val entry = change.after
        if (entry == null) {
            change.before?.let { values.remove(firm, it.id) }
            return
        }
        val data = entry.data
        val member = data.path(TimeEntryKind.MEMBER_ID).asText()
        val job = uuidIn(data, TimeEntryKind.JOB_ID)
        val date = LocalDate.parse(data.path(TimeEntryKind.DATE).asText())
        val kept = values.find(firm, entry.id)?.takeIf { it.memberSub == member && it.jobId == job && it.billableRate != null }
        val cards = if (kept == null) rates.cards(firm) else null
        val (billableRate, costRate) = kept?.let { it.billableRate to it.costRate } ?: pricesOf(firm, cards!!, member, job, data)
        val row =
            TimeValueRow(
                entry.id,
                member,
                entry.clientId,
                job,
                date,
                data.path(TimeEntryKind.MINUTES).asInt(0),
                data.path(TimeEntryKind.BILLABLE).asBoolean(true),
                billableRate,
                costRate,
                currencies.currencyOf(date.year) ?: currencies.currencyOf(AbsenceCover.dayOf(clock.instant()).year).orEmpty(),
            )
        values.save(firm, row, clock.instant())
        job?.let { checkMoneyBudget(change, it) }
    }

    /** Tells the job's people when its priced time reaches a share of `budgetAmount` (the alert is once per share, AF36). */
    private fun checkMoneyBudget(
        change: RecordChange,
        jobId: UUID,
    ) {
        val firm = change.caller.firmId
        val job = recordData(RecordTables.JOB, firm, jobId) ?: return
        val (currency, _) = BudgetAlerts.budgetAmountOf(job) ?: return
        alerts?.checkValue(change.caller, job, values.pricedOfJob(firm, jobId, currency))
    }

    private fun pricesOf(
        firm: UUID,
        cards: RateCards,
        member: String,
        job: UUID?,
        data: com.fasterxml.jackson.databind.JsonNode,
    ) = run {
        val own: MemberRates? = cards.members[member]
        val service = serviceKeyOf(firm, job ?: jobOfTask(firm, uuidIn(data, TimeEntryKind.TASK_ID)))?.let { cards.services[it] }
        (own?.billableRate ?: service?.billableRate) to own?.costRate
    }

    private fun jobOfTask(
        firm: UUID,
        task: UUID?,
    ): UUID? = task?.let { recordData(RecordTables.TASK, firm, it) }?.let { uuidIn(it.data, TimeEntryKind.JOB_ID) }

    /** The service key of job [job], or null. */
    fun serviceKeyOf(
        firm: UUID,
        job: UUID?,
    ): String? =
        job
            ?.let { recordData(RecordTables.JOB, firm, it) }
            ?.data
            ?.path("serviceKey")
            ?.asText(null)

    private fun recordData(
        table: String,
        firm: UUID,
        id: UUID,
    ): StoredRecord? = store.reader.find(table, firm, id)?.let(store.rows::toModel)

    private fun on(firm: UUID) = flags.enabled(FeatureFlags.TIME_TRACKING, firm.toString(), emptySet())
}

/** The value of time per client group (`GET /v1/time-values`, AF24); the cost only for a caller with `firm.manage`. */
class TimeValueService(
    private val transactions: FirmTransactions,
    private val values: TimeValueStore,
    private val permissions: FirmPermissions,
) {
    /** The period's sums (at most a year); [ClientTimeValue.cost] is zero and not shown unless the caller may see costs. */
    fun summary(
        caller: Caller,
        from: LocalDate,
        to: LocalDate,
    ): Pair<List<ClientTimeValue>, Boolean> {
        if (to < from || to > from.plusDays(MAX_DAYS)) throw ValidationFailedException("to", "invalid")
        val viewer = ValueViewer(caller.sub, caller.may(WorkPermissions.CLIENT_RESTRICTED_READ))
        val rows = transactions.inFirm(caller.firmId) { values.summary(caller.firmId, from, to, viewer) }
        return rows to permissions.holds(caller, FIRM_MANAGE)
    }

    companion object {
        const val FIRM_MANAGE = "firm.manage"
        private const val MAX_DAYS = 366L
    }
}
