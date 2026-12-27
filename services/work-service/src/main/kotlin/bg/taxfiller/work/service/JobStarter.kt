package bg.taxfiller.work.service

import bg.taxfiller.records.StoredAnswer
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.DeadlineSource
import bg.taxfiller.work.model.DueSource
import bg.taxfiller.work.model.JobOrder
import bg.taxfiller.work.model.JobStart
import bg.taxfiller.work.model.JobTemplateKind
import bg.taxfiller.work.model.JobTemplatePlan
import bg.taxfiller.work.model.Recurrence
import bg.taxfiller.work.model.RuleDeadline
import bg.taxfiller.work.model.StartedJob
import bg.taxfiller.work.model.ValidationFailedException
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.http.HttpStatus
import java.time.LocalDate
import java.util.UUID

/** 409 `not_on_demand`: the template's work comes back by itself, or the template is paused. */
class NotOnDemandException(
    code: String = "not_on_demand",
) : ProblemException(HttpStatus.CONFLICT, code, "The template does not start a job now")

/** The ports of [JobStarter]: the rule packs, what makes a job from a template, what sends its document list, and JSON. */
data class JobStarterPorts(
    val source: DeadlineSource,
    val maker: TemplateJobMaker,
    val requests: JobRequestSender,
    val json: ObjectMapper,
)

/** The due date a start found, with the period of the rule's date. */
private data class FoundDue(
    val due: LocalDate?,
    val source: String,
    val period: String?,
)

/**
 * Starts the work of a `once` or `event` template for a client (TX04, flag `firm.service_catalogue`) on a date a member
 * names: the day it begins, or the day the event happened. The due date is the first date of the template's rule whose
 * period holds that day and that is not before it (the tax-engine pack of that year), else the template's days after it. The
 * job is made as the caller (their `job.write` on the client is checked by the record rules), with checklist and tasks,
 * and with `sendRequest` its document list goes out in the same transaction. A retry with the same `Idempotency-Key`
 * gets the first answer.
 */
class JobStarter(
    private val core: RecordCore,
    private val ports: JobStarterPorts,
) {
    private val store = core.store

    fun start(
        caller: Caller,
        key: UUID,
        start: JobStart,
        bearerToken: String?,
    ): StartedJob {
        if (start.date.year !in MIN_YEAR..MAX_YEAR) throw ValidationFailedException("date", "out_of_range")
        val plan = core.transactions.inFirm(caller.firmId) { planOf(caller, start.templateId) }
        val found = dueOf(plan, start.date, bearerToken)
        val body = ports.json.writeValueAsString(start)
        return core.transactions.inFirm(caller.firmId) {
            store.idempotency.previous(caller.firmId, key, body)?.let { ports.json.readValue(it.body, StartedJob::class.java) }
                ?: make(caller, plan, start, found).also {
                    store.idempotency.remember(caller.firmId, key, body, StoredAnswer(CREATED, ports.json.writeValueAsString(it)))
                }
        }
    }

    private fun planOf(
        caller: Caller,
        templateId: UUID,
    ): JobTemplatePlan {
        val template =
            store.reader.find(JobTemplateKind.table, caller.firmId, templateId)?.let(store.rows::toModel) ?: throw NotFoundException()
        if (template.status != JobTemplateKind.ACTIVE) throw NotOnDemandException("template_paused")
        return JobTemplatePlan.of(template).also { if (it.recurrence != null) throw NotOnDemandException() }
    }

    private fun make(
        caller: Caller,
        plan: JobTemplatePlan,
        start: JobStart,
        found: FoundDue,
    ): StartedJob {
        val period = found.period ?: MONTH.format(start.date.year, start.date.monthValue)
        val job = ports.maker.make(caller, plan, JobOrder(start.clientId, start.entityId, start.engagementId, period, plan.name, found.due))
        val request = if (start.sendRequest) ports.requests.sendIn(caller, job, null) else null
        return StartedJob(job.id, found.due, found.source, request?.id)
    }

    private fun dueOf(
        plan: JobTemplatePlan,
        date: LocalDate,
        bearerToken: String?,
    ): FoundDue {
        val rule = plan.dueRule ?: plan.pendingRule
        val dated = rule?.let { first(ports.source.deadlines(date.year, bearerToken), it, date) }
        return when {
            dated != null -> FoundDue(dated.due, DueSource.RULE, dated.period)
            plan.dueRule != null -> FoundDue(null, DueSource.NONE, null)
            else -> FoundDue(date.plusDays(plan.dueDays.toLong()), DueSource.DAYS, null)
        }
    }

    private fun first(
        deadlines: List<RuleDeadline>,
        rule: String,
        date: LocalDate,
    ): RuleDeadline? =
        deadlines
            .filter { it.ruleKey == rule && it.period != null && holds(it.period, date) && !it.due.isBefore(date) }
            .minByOrNull { it.due }

    /** Whether [period] (`2026`, `2026-Q1`, `2026-03`) contains [date]. */
    private fun holds(
        period: String,
        date: LocalDate,
    ): Boolean =
        when {
            Recurrence.YEARLY.fits(period) -> period == date.year.toString()
            Recurrence.QUARTERLY.fits(period) -> period == "${date.year}-Q${(date.monthValue - 1) / MONTHS_PER_QUARTER + 1}"
            else -> period == MONTH.format(date.year, date.monthValue)
        }

    private companion object {
        const val CREATED = 201
        const val MONTH = "%d-%02d"
        const val MONTHS_PER_QUARTER = 3
        const val MIN_YEAR = 2020
        const val MAX_YEAR = 2100
    }
}
