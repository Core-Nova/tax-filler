package bg.taxfiller.work.service

import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.JobOrder
import bg.taxfiller.work.model.JobTemplateKind
import bg.taxfiller.work.model.JobTemplatePlan
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TaskKind
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/**
 * Makes one job from a job template: the job (it keeps `templateId`), the checklist steps and one task per template task
 * (`source` template, `templateKey` `recurring:<id>@<version>`), all in the caller's firm transaction and through the
 * record rules, so whoever [make] acts for is checked and named as in any other create.
 */
class TemplateJobMaker(
    private val commands: RecordCommandService,
    private val checklists: ChecklistService,
    private val json: ObjectMapper,
) {
    fun make(
        who: Caller,
        plan: JobTemplatePlan,
        order: JobOrder,
        jobId: UUID = UUID.randomUUID(),
    ): StoredRecord {
        val server = json.createObjectNode().put(JobKind.TEMPLATE_ID, plan.id.toString())
        val job = commands.createIn(JobKind, who, jobData(plan, order), server, jobId)
        if (plan.checklist.isNotEmpty()) checklists.append(who, job.id, plan.checklist)
        plan.tasks.forEach { commands.createIn(TaskKind, who, taskData(plan, job, order, it)) }
        return job
    }

    private fun jobData(
        plan: JobTemplatePlan,
        order: JobOrder,
    ): ObjectNode =
        json.createObjectNode().apply {
            put(TITLE, order.title.take(MAX_TITLE))
            put(RecordRules.CLIENT_ID, order.clientId.toString())
            put(ENTITY_ID, order.entityId.toString())
            put(JobTemplateKind.SERVICE_KEY, plan.serviceKey)
            order.period?.let { put(PERIOD, it) }
            order.engagementId?.let { put(ENGAGEMENT_ID, it.toString()) }
            order.due?.let { put(DUE, it.toString()) }
        }

    private fun taskData(
        plan: JobTemplatePlan,
        job: StoredRecord,
        order: JobOrder,
        task: ObjectNode,
    ): ObjectNode =
        json.createObjectNode().apply {
            put(TITLE, task.path(TITLE).asText().take(MAX_TITLE))
            put(JOB_ID, job.id.toString())
            put(SOURCE, TEMPLATE_SOURCE)
            put(TEMPLATE_KEY, "$KEY_PREFIX${plan.id}@${plan.version}")
            order.due?.let { put(DUE, it.plusDays(task.path(OFFSET).asLong(0)).toString()) }
            task.path(PRIORITY).takeIf { it.isTextual }?.let { put(PRIORITY, it.asText()) }
        }

    private companion object {
        const val MAX_TITLE = 200
        const val TITLE = "title"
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
