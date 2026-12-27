package bg.taxfiller.work.service

import bg.taxfiller.work.entity.RecurringJobRow
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.DeadlineSource
import bg.taxfiller.work.model.DuePeriod
import bg.taxfiller.work.model.EngagementSubject
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.JobOrder
import bg.taxfiller.work.model.JobTemplatePlan
import bg.taxfiller.work.model.KnownEngagement
import bg.taxfiller.work.model.Recurrence
import bg.taxfiller.work.model.RecurrencePeriods
import bg.taxfiller.work.model.RecurringGenerated
import bg.taxfiller.work.model.RuleDeadline
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.repository.EngagementProjection
import bg.taxfiller.work.repository.RecurringWorkStore
import org.slf4j.LoggerFactory
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** The ports of [RecurringJobGenerator]: its store, the rule packs, what makes a job from a template, the engagements known from events and the flags. */
data class RecurringPorts(
    val store: RecurringWorkStore,
    val source: DeadlineSource,
    val maker: TemplateJobMaker,
    val engagements: EngagementProjection,
    val flags: FeatureFlags,
)

/**
 * `POST /v1/job-templates/generate` (AF08): for every active job template, one job per engagement of its service and
 * per period that falls due from [generate]'s day to `leadDays` after it. A period's due date is the compliance
 * calendar's: the date of the template's `dueRule` in the `deadlines` section of the tax-engine rule pack of each year
 * read (every date `[verify]` there, never computed here), else the firm's `dueDaysAfterPeriod` after the period ends; a
 * `pendingDueRule` (TX04) wins over those days once a pack holds it. `once` and `event` templates are not generated.
 * Each job gets the template's checklist steps and tasks (`source` template, `templateKey` `recurring:<id>@<version>`).
 * Idempotent: an engagement and period that has a job, or that generation made before (`recurring_job`, even if that
 * job was deleted since), is counted as existing. The jobs are made by the system for the caller (history names the
 * caller), in one firm transaction. Logs carry counts only.
 */
class RecurringJobGenerator(
    core: RecordCore,
    private val ports: RecurringPorts,
) {
    private val transactions = core.transactions
    private val clock = core.clock
    private val rows = core.store.rows
    private val log = LoggerFactory.getLogger(RecurringJobGenerator::class.java)

    fun generate(
        caller: Caller,
        asOf: LocalDate?,
        bearerToken: String?,
        source: DeadlineSource = ports.source,
    ): Pair<LocalDate, RecurringGenerated> {
        val day = asOf ?: clock.instant().atZone(ZONE).toLocalDate()
        if (day.year !in MIN_YEAR..MAX_YEAR) throw ValidationFailedException(AS_OF, "out_of_range")
        val plans =
            transactions.inFirm(caller.firmId) {
                ports.store
                    .activeTemplates(caller.firmId)
                    .map { JobTemplatePlan.of(rows.toModel(it)) }
                    .filter { it.recurrence != null }
            }
        val calendar = calendar(plans, day, bearerToken, source)
        val system = Caller.systemFor(caller.firmId, caller.actorId)
        var created = 0
        var existing = 0
        transactions.inFirm(caller.firmId) {
            plans.forEach { plan ->
                val periods = periods(plan, calendar, day)
                engagements(caller.firmId, plan.serviceKey).forEach { engagement ->
                    val made = periods.filter(engagement::wants).map { make(system, plan, engagement.subject, it) }
                    created += made.count { it }
                    existing += made.count { !it }
                }
            }
        }
        val missing =
            plans.mapNotNull { it.dueRule }.distinct().filter { rule ->
                calendar.values.none { year -> year.any { it.ruleKey == rule } }
            }
        log.info("recurring work generated: templates={} created={} existing={}", plans.size, created, existing)
        return day to RecurringGenerated(created, existing, plans.size, missing.sorted())
    }

    /**
     * The engagements of a service: those the firm's jobs name, and with `firm.recurring_schedule` also those known from
     * practice-service's events, whose dates then count.
     */
    private fun engagements(
        firmId: UUID,
        serviceKey: String,
    ): List<KnownEngagement> {
        val named = ports.store.engagements(firmId, serviceKey).map { KnownEngagement(it) }
        if (!ports.flags.enabled(FeatureFlags.RECURRING_SCHEDULE, firmId.toString(), emptySet())) return named
        val known = ports.engagements.of(firmId, serviceKey)
        val ids = known.map { it.subject.engagementId }.toSet()
        return known + named.filter { it.subject.engagementId !in ids }
    }

    /** The deadlines of every year a template's periods may come from; read only when a template names a rule. */
    private fun calendar(
        plans: List<JobTemplatePlan>,
        day: LocalDate,
        bearerToken: String?,
        source: DeadlineSource,
    ): Map<Int, List<RuleDeadline>> {
        if (plans.none { it.dueRule != null || it.pendingRule != null }) return emptyMap()
        val last = day.plusDays(plans.maxOf { it.leadDays }.toLong()).year
        return (day.year - 1..last).associateWith { source.deadlines(it, bearerToken) }
    }

    /** The periods of [plan] due from [day] to its lead days after it, earliest first, each once. */
    private fun periods(
        plan: JobTemplatePlan,
        calendar: Map<Int, List<RuleDeadline>>,
        day: LocalDate,
    ): List<DuePeriod> {
        val until = day.plusDays(plan.leadDays.toLong())
        val recurrence = plan.recurrence ?: return emptyList()
        val ruled = (plan.dueRule ?: plan.pendingRule)?.let { rulePeriods(it, recurrence, calendar) }.orEmpty()
        val all =
            if (plan.dueRule != null || ruled.isNotEmpty()) {
                ruled
            } else {
                (day.year - 1..until.year).flatMap { RecurrencePeriods.of(recurrence, it, plan.dueDays) }
            }
        return all
            .filter { !it.due.isBefore(day) && !it.due.isAfter(until) }
            .distinctBy { it.period }
            .sortedBy { it.due }
    }

    private fun rulePeriods(
        rule: String,
        recurrence: Recurrence,
        calendar: Map<Int, List<RuleDeadline>>,
    ): List<DuePeriod> =
        calendar.values
            .flatten()
            .filter { it.ruleKey == rule && it.period != null && recurrence.fits(it.period) }
            .map { DuePeriod(it.period!!, it.due) }

    /** Makes the job of [period] for [subject] unless it exists or was made before; true when made. */
    private fun make(
        system: Caller,
        plan: JobTemplatePlan,
        subject: EngagementSubject,
        period: DuePeriod,
    ): Boolean {
        if (ports.store.jobExists(system.firmId, subject.engagementId, period.period)) return false
        val jobId = UUID.randomUUID()
        val claim = RecurringJobRow(system.firmId, plan.id, subject.engagementId, period.period, jobId, clock.instant())
        if (!ports.store.claim(claim)) return false
        val title = "${plan.name} ${period.period}"
        val order = JobOrder(subject.clientId, subject.entityId, subject.engagementId, period.period, title, period.due)
        ports.maker.make(system, plan, order, jobId)
        return true
    }

    private companion object {
        val ZONE: ZoneId = ZoneId.of("Europe/Sofia")
        const val MIN_YEAR = 2020
        const val MAX_YEAR = 2100
        const val AS_OF = "asOf"
    }
}
