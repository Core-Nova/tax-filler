package bg.taxfiller.work.service

import bg.taxfiller.catalogue.CatalogueService
import bg.taxfiller.catalogue.ServiceCatalogues
import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.DeadlineSource
import bg.taxfiller.work.model.JobTemplateKind
import bg.taxfiller.work.model.Recurrence
import bg.taxfiller.work.model.RuleDeadline
import bg.taxfiller.work.model.RuleFallback
import bg.taxfiller.work.model.SeededJobTemplates
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.repository.RecurringWorkStore
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.LocalDate

/** The ports of [JobTemplateSeeder] besides the record commands: the ready-made services, the templates kept, the rule packs. */
data class SeederPorts(
    val catalogues: ServiceCatalogues,
    val country: String,
    val templates: RecurringWorkStore,
    val source: DeadlineSource,
    val json: ObjectMapper,
)

/** Which rule keys the calendar holds, and with which periods. */
private class KnownRules(
    deadlines: List<RuleDeadline>,
) {
    private val periods = deadlines.groupBy({ it.ruleKey }, { it.period })

    /** Whether [rule] can date work of [recurrence] (null: started on demand, any period will do). */
    fun holds(
        rule: String,
        recurrence: Recurrence?,
    ): Boolean = periods[rule]?.any { recurrence == null || (it != null && recurrence.fits(it)) } == true
}

/**
 * Makes job templates from the ready-made services of the firm's country (TX04, flag `firm.service_catalogue`): the
 * checklist, the standard tasks, the documents to ask for, who prepares and reviews, and the deadline rule. A rule that no
 * pack of this or the next year holds is not lost: the template counts the catalogue's planning days and keeps the rule in
 * `pendingDueRule`, which generation uses as soon as a pack holds it; the answer names each of them. A service the firm
 * has a template for (active or paused) is skipped. The templates are the firm's own and may be edited.
 */
class JobTemplateSeeder(
    private val core: RecordCore,
    private val commands: RecordCommandService,
    private val ports: SeederPorts,
) {
    fun seed(
        caller: Caller,
        keys: List<String>,
        language: String,
        bearerToken: String?,
    ): SeededJobTemplates {
        val data = ports.catalogues.of(ports.country) ?: throw NotFoundException()
        val chosen =
            keys
                .mapIndexed {
                        i,
                        key,
                    ->
                    data.service(key) ?: throw ValidationFailedException("keys[$i]", "not_found")
                }.distinctBy { it.key }
        val known = knownRules(chosen, bearerToken)
        return core.transactions.inFirm(caller.firmId) {
            val taken = ports.templates.templatedServices(caller.firmId)
            val (skipped, wanted) = chosen.partition { it.key in taken }
            val fallbacks = wanted.mapNotNull { fallback(it, known) }
            val pending = fallbacks.associateBy { it.serviceKey }
            val writer = CatalogueTemplates(data, language, ports.json)
            val made =
                wanted.map { service ->
                    val server = pending[service.key]?.let { ports.json.createObjectNode().put(JobTemplateKind.PENDING_RULE, it.dueRule) }
                    commands.createIn(JobTemplateKind, caller, writer.template(service, server == null), server)
                }
            SeededJobTemplates(made, skipped.map { it.key }, fallbacks)
        }
    }

    /** The rules of this and the next year's packs; tax-engine is asked only when a chosen service names a rule. */
    private fun knownRules(
        chosen: List<CatalogueService>,
        bearerToken: String?,
    ): KnownRules {
        if (chosen.none { it.dueRule != null }) return KnownRules(emptyList())
        val year = LocalDate.ofInstant(core.clock.instant(), AbsenceCover.FIRM_ZONE).year
        return KnownRules((year..year + 1).flatMap { ports.source.deadlines(it, bearerToken) })
    }

    private fun fallback(
        service: CatalogueService,
        known: KnownRules,
    ): RuleFallback? {
        val rule = service.dueRule ?: return null
        return if (known.holds(rule, Recurrence.of(service.recurrence))) null else RuleFallback(service.key, rule, service.dueDays)
    }

    companion object {
        const val BULGARIAN = "bg"
    }
}
