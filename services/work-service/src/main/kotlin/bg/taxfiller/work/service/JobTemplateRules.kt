package bg.taxfiller.work.service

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
class JobTemplateRules : RecordRules {
    override val type = JobTemplateKind.type

    override fun clientIdOf(draft: Draft): UUID? = null

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data.deepCopy()
        val problems = mutableListOf<FieldProblem>()
        val hasRule = data.hasNonNull(JobTemplateKind.DUE_RULE)
        val hasDays = data.hasNonNull(JobTemplateKind.DUE_DAYS)
        if (hasRule == hasDays) problems += FieldProblem(JobTemplateKind.DUE_RULE, if (hasRule) CONFLICT else REQUIRED)
        val steps = data.path(JobTemplateKind.CHECKLIST)
        if (steps.isArray) problems += stepProblems(steps)
        if (problems.isNotEmpty()) throw ValidationFailedException(problems)
        if (steps.isArray) data.putArray(JobTemplateKind.CHECKLIST).apply { steps.forEach { add(it.asText().trim()) } }
        if (!data.hasNonNull(JobTemplateKind.LEAD_DAYS)) data.put(JobTemplateKind.LEAD_DAYS, JobTemplateKind.DEFAULT_LEAD_DAYS)
        return data
    }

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
