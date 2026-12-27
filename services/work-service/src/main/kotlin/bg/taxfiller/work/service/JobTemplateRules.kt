package bg.taxfiller.work.service

import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.FieldProblem
import bg.taxfiller.work.model.JobTemplateKind
import bg.taxfiller.work.model.ValidationFailedException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/**
 * The checks of a job template (AF08) beyond its schema: exactly one source of due dates (the compliance calendar's
 * `dueRule` or the firm's `dueDaysAfterPeriod`; neither or both is 400 on `dueRule`), checklist steps of 1 to 200
 * characters without repeats, and `leadDays` filled with the default. Whether the rule exists in a year's rule pack is
 * only known at generation (`missingRules`), since packs come and go by year. Firm-wide: no client group.
 */
class JobTemplateRules(
    private val flags: FeatureFlags,
) : RecordRules {
    override val type = JobTemplateKind.type

    override fun clientIdOf(draft: Draft): UUID? = null

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data.deepCopy()
        val problems = mutableListOf<FieldProblem>()
        val hasRule = data.hasNonNull(JobTemplateKind.DUE_RULE)
        val hasDays = data.hasNonNull(JobTemplateKind.DUE_DAYS)
        if (hasRule == hasDays) problems += FieldProblem(JobTemplateKind.DUE_RULE, if (hasRule) CONFLICT else REQUIRED)
        problems += recurrenceProblems(draft, data)
        val steps = data.path(JobTemplateKind.CHECKLIST)
        if (steps.isArray) problems += stepProblems(steps)
        if (problems.isNotEmpty()) throw ValidationFailedException(problems)
        if (steps.isArray) data.putArray(JobTemplateKind.CHECKLIST).apply { steps.forEach { add(it.asText().trim()) } }
        if (dueChanged(draft.before?.data, data)) data.remove(JobTemplateKind.PENDING_RULE)
        val onDemand = data.path(JobTemplateKind.RECURRENCE).asText() in JobTemplateKind.ON_DEMAND
        if (!onDemand && !data.hasNonNull(JobTemplateKind.LEAD_DAYS)) data.put(JobTemplateKind.LEAD_DAYS, JobTemplateKind.DEFAULT_LEAD_DAYS)
        return data
    }

    /** `once` and `event` need `firm.service_catalogue` (a template that has one keeps it) and take no `leadDays`: nothing is made ahead. */
    private fun recurrenceProblems(
        draft: Draft,
        data: JsonNode,
    ): List<FieldProblem> {
        val recurrence = data.path(JobTemplateKind.RECURRENCE).asText()
        if (recurrence !in JobTemplateKind.ON_DEMAND) return emptyList()
        val had =
            draft.before
                ?.data
                ?.path(JobTemplateKind.RECURRENCE)
                ?.asText() == recurrence
        val roles =
            draft.caller.principal
                ?.wsRoles
                .orEmpty()
        val offered = had || flags.enabled(FeatureFlags.SERVICE_CATALOGUE, draft.caller.firmId.toString(), roles)
        return listOfNotNull(
            FieldProblem(JobTemplateKind.RECURRENCE, "not_available").takeUnless { offered },
            FieldProblem(JobTemplateKind.LEAD_DAYS, "unexpected").takeIf { data.hasNonNull(JobTemplateKind.LEAD_DAYS) },
        )
    }

    /** Whether an edit chose another due date: then the firm has decided, and the rule it waited for is dropped. */
    private fun dueChanged(
        before: JsonNode?,
        after: JsonNode,
    ): Boolean =
        before != null &&
            listOf(JobTemplateKind.DUE_RULE, JobTemplateKind.DUE_DAYS).any { before.path(it).asText("") != after.path(it).asText("") }

    private fun stepProblems(steps: JsonNode): List<FieldProblem> {
        val seen = mutableSetOf<String>()
        return steps.mapIndexedNotNull { i, step ->
            val text = if (step.isTextual) step.asText().trim() else ""
            when {
                text.isEmpty() || text.length > MAX_STEP -> FieldProblem("${JobTemplateKind.CHECKLIST}[$i]", INVALID)
                !seen.add(text) -> FieldProblem("${JobTemplateKind.CHECKLIST}[$i]", DUPLICATE)
                else -> null
            }
        }
    }

    private companion object {
        const val MAX_STEP = 200
        const val REQUIRED = "required"
        const val CONFLICT = "conflict"
        const val INVALID = "invalid"
        const val DUPLICATE = "duplicate"
    }
}
