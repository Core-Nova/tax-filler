package bg.taxfiller.work.service

import bg.taxfiller.work.entity.RecurringJobRow
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.DeadlineSource
import bg.taxfiller.work.model.DuePeriod
import bg.taxfiller.work.model.EngagementSubject
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.JobTemplateKind
import bg.taxfiller.work.model.Recurrence
import bg.taxfiller.work.model.RecurrencePeriods
import bg.taxfiller.work.model.RecurringGenerated
import bg.taxfiller.work.model.RuleDeadline
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TaskKind
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.repository.RecurringWorkStore
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import org.slf4j.LoggerFactory
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** The ports of [RecurringJobGenerator] besides the record commands: its store, the rule packs and JSON. */
data class RecurringPorts(
    val store: RecurringWorkStore,
    val source: DeadlineSource,
    val json: ObjectMapper,
)

/** A job template as generation reads it. */
private data class TemplatePlan(
    val id: UUID,
    val version: Int,
    val name: String,
    val serviceKey: String,
    val recurrence: Recurrence,
    val dueRule: String?,
    val dueDays: Int,
    val leadDays: Int,
    val checklist: List<String>,
    val tasks: List<ObjectNode>,
)

/**
 * `POST /v1/job-templates/generate` (AF08): for every active job template, one job per engagement of its service and
 * per period that falls due from [generate]'s day to `leadDays` after it. A period's due date is the compliance
 * calendar's: the date of the template's `dueRule` in the `deadlines` section of the tax-engine rule pack of each year
 * read (every date `[verify]` there, never computed here), else the firm's `dueDaysAfterPeriod` after the period ends.
 * Each job gets the template's checklist steps and tasks (`source` template, `templateKey` `recurring:<id>@<version>`).
 * Idempotent: an engagement and period that has a job, or that generation made before (`recurring_job`, even if that
 * job was deleted since), is counted as existing. The jobs are made by the system for the caller (history names the
 * caller), in one firm transaction. Logs carry counts only.
 */
class RecurringJobGenerator(
    core: RecordCore,
    private val commands: RecordCommandService,
    private val checklists: ChecklistService,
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
    ): Pair<LocalDate, RecurringGenerated> {
        val day = asOf ?: clock.instant().atZone(ZONE).toLocalDate()
        if (day.year !in MIN_YEAR..MAX_YEAR) throw ValidationFailedException(AS_OF, "out_of_range")
        val plans = transactions.inFirm(caller.firmId) { ports.store.activeTemplates(caller.firmId).map { plan(rows.toModel(it)) } }
        val calendar = calendar(plans, day, bearerToken)
        val system = Caller.systemFor(caller.firmId, caller.actorId)
        var created = 0
        var existing = 0
        transactions.inFirm(caller.firmId) {
            plans.forEach { plan ->
                val periods = periods(plan, calendar, day)
                ports.store.engagements(caller.firmId, plan.serviceKey).forEach { subject ->
                    periods.forEach { period -> if (make(system, plan, subject, period)) created++ else existing++ }
                }
            }
        }
        val missing =
            plans.mapNotNull { it.dueRule }.distinct().filter { rule ->
                calendar.values.none { year ->
                    year.any {
                        it.ruleKey ==
                            rule
                    }
                }
            }
        log.info("recurring work generated: templates={} created={} existing={}", plans.size, created, existing)
        return day to RecurringGenerated(created, existing, plans.size, missing.sorted())
    }

    /** The deadlines of every year a template's periods may come from; read only when a template names a rule. */
    private fun calendar(
        plans: List<TemplatePlan>,
        day: LocalDate,
        bearerToken: String?,
    ): Map<Int, List<RuleDeadline>> {
        if (plans.none { it.dueRule != null }) return emptyMap()
        val last = day.plusDays(plans.maxOf { it.leadDays }.toLong()).year
        return (day.year - 1..last).associateWith { ports.source.deadlines(it, bearerToken) }
    }

    /** The periods of [plan] due from [day] to its lead days after it, earliest first, each once. */
    private fun periods(
        plan: TemplatePlan,
        calendar: Map<Int, List<RuleDeadline>>,
        day: LocalDate,
    ): List<DuePeriod> {
        val until = day.plusDays(plan.leadDays.toLong())
        val all =
            if (plan.dueRule != null) {
                calendar.values
                    .flatten()
                    .filter { it.ruleKey == plan.dueRule && it.period != null && plan.recurrence.fits(it.period) }
                    .map { DuePeriod(it.period!!, it.due) }
            } else {
                (day.year - 1..until.year).flatMap { RecurrencePeriods.of(plan.recurrence, it, plan.dueDays) }
            }
        return all
            .filter { !it.due.isBefore(day) && !it.due.isAfter(until) }
            .distinctBy { it.period }
            .sortedBy { it.due }
    }

    /** Makes the job of [period] for [subject] unless it exists or was made before; true when made. */
    private fun make(
        system: Caller,
        plan: TemplatePlan,
        subject: EngagementSubject,
        period: DuePeriod,
    ): Boolean {
        if (ports.store.jobExists(system.firmId, subject.engagementId, period.period)) return false
        val jobId = UUID.randomUUID()
        val claim = RecurringJobRow(system.firmId, plan.id, subject.engagementId, period.period, jobId, clock.instant())
        if (!ports.store.claim(claim)) return false
        val job = commands.createIn(JobKind, system, jobData(plan, subject, period), id = jobId)
        if (plan.checklist.isNotEmpty()) checklists.append(system, job.id, plan.checklist)
        plan.tasks.forEach { commands.createIn(TaskKind, system, taskData(plan, job, period, it)) }
        return true
    }

    private fun jobData(
        plan: TemplatePlan,
        subject: EngagementSubject,
        period: DuePeriod,
    ): ObjectNode =
        ports.json.createObjectNode().apply {
            put(TITLE, "${plan.name} ${period.period}".take(MAX_TITLE))
            put(CLIENT_ID, subject.clientId.toString())
            put(ENTITY_ID, subject.entityId.toString())
            put(JobTemplateKind.SERVICE_KEY, plan.serviceKey)
            put(PERIOD, period.period)
            put(ENGAGEMENT_ID, subject.engagementId.toString())
            put(DUE, period.due.toString())
        }

    private fun taskData(
        plan: TemplatePlan,
        job: StoredRecord,
        period: DuePeriod,
        task: ObjectNode,
    ): ObjectNode =
        ports.json.createObjectNode().apply {
            put(TITLE, task.path(TITLE).asText().take(MAX_TITLE))
            put(JOB_ID, job.id.toString())
            put(SOURCE, TEMPLATE_SOURCE)
            put(TEMPLATE_KEY, "$KEY_PREFIX${plan.id}@${plan.version}")
            put(DUE, period.due.plusDays(task.path(OFFSET).asLong(0)).toString())
            task.path(PRIORITY).takeIf { it.isTextual }?.let { put(PRIORITY, it.asText()) }
        }

    private fun plan(record: StoredRecord): TemplatePlan {
        val data = record.data
        return TemplatePlan(
            record.id,
            record.version,
            data.path(JobTemplateKind.NAME).asText(),
            data.path(JobTemplateKind.SERVICE_KEY).asText(),
            Recurrence.of(data.path(JobTemplateKind.RECURRENCE).asText()) ?: Recurrence.YEARLY,
            data.path(JobTemplateKind.DUE_RULE).takeIf { it.isTextual }?.asText(),
            data.path(JobTemplateKind.DUE_DAYS).asInt(0),
            data.path(JobTemplateKind.LEAD_DAYS).asInt(JobTemplateKind.DEFAULT_LEAD_DAYS),
            data.path(JobTemplateKind.CHECKLIST).map { it.asText() },
            data.path(JobTemplateKind.TASKS).filterIsInstance<ObjectNode>(),
        )
    }

    private companion object {
        val ZONE: ZoneId = ZoneId.of("Europe/Sofia")
        const val MIN_YEAR = 2020
        const val MAX_YEAR = 2100
        const val MAX_TITLE = 200
        const val AS_OF = "asOf"
        const val TITLE = "title"
        const val CLIENT_ID = "clientId"
        const val ENTITY_ID = "entityId"
        const val PERIOD = "period"
        const val ENGAGEMENT_ID = "engagementId"
        const val DUE = "due"
        const val JOB_ID = "jobId"
        const val SOURCE = "source"
        const val TEMPLATE_SOURCE = "template"
        const val TEMPLATE_KEY = "templateKey"
        const val KEY_PREFIX = "recurring:"
        const val PRIORITY = "priority"
        const val OFFSET = "dueOffsetDays"
    }
}
