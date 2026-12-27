package bg.taxfiller.work.model

import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.LocalDate
import java.util.UUID

/** A job template as the making of a job reads it; [recurrence] null: its work is started on demand (`once`, `event`). */
data class JobTemplatePlan(
    val id: UUID,
    val version: Int,
    val name: String,
    val serviceKey: String,
    val recurrence: Recurrence?,
    val dueRule: String?,
    /** The rule the template waits for (TX04): used as soon as a pack holds it, [dueDays] until then. */
    val pendingRule: String?,
    val dueDays: Int,
    val leadDays: Int,
    val checklist: List<String>,
    val tasks: List<ObjectNode>,
    val requestItems: List<ObjectNode>,
    val requestDays: Int?,
) {
    companion object {
        fun of(record: StoredRecord): JobTemplatePlan {
            val data = record.data
            return JobTemplatePlan(
                record.id,
                record.version,
                data.path(JobTemplateKind.NAME).asText(),
                data.path(JobTemplateKind.SERVICE_KEY).asText(),
                Recurrence.of(data.path(JobTemplateKind.RECURRENCE).asText()),
                data.path(JobTemplateKind.DUE_RULE).takeIf { it.isTextual }?.asText(),
                data.path(JobTemplateKind.PENDING_RULE).takeIf { it.isTextual }?.asText(),
                data.path(JobTemplateKind.DUE_DAYS).asInt(0),
                data.path(JobTemplateKind.LEAD_DAYS).asInt(JobTemplateKind.DEFAULT_LEAD_DAYS),
                data.path(JobTemplateKind.CHECKLIST).map { it.asText() },
                data.path(JobTemplateKind.TASKS).filterIsInstance<ObjectNode>(),
                data.path(JobTemplateKind.REQUEST_ITEMS).filterIsInstance<ObjectNode>(),
                data.path(JobTemplateKind.REQUEST_DAYS).takeIf { it.isInt }?.asInt(),
            )
        }
    }
}

/** Whom a job from a template is for, its period and due date (null: no date is known). */
data class JobOrder(
    val clientId: UUID,
    val entityId: UUID,
    val engagementId: UUID?,
    val period: String?,
    val title: String,
    val due: LocalDate?,
)

/** What a member asks when starting a `once` or `event` template: [date] is the day the work starts or the event happened. */
data class JobStart(
    val templateId: UUID,
    val clientId: UUID,
    val entityId: UUID,
    val engagementId: UUID?,
    val date: LocalDate,
    val sendRequest: Boolean,
)

/** Where a started job's due date comes from. */
object DueSource {
    const val RULE = "rule"
    const val DAYS = "days"

    /** The template names a rule and the calendar read has no date for the day: the job is made without a due date. */
    const val NONE = "none"
}

/** The job a start made, and its document request when one was asked for. */
data class StartedJob(
    val jobId: UUID,
    val due: LocalDate?,
    val dueSource: String,
    val requestId: UUID?,
)

/** A template made from the service catalogue whose deadline rule no pack holds yet, with the days it counts meanwhile. */
data class RuleFallback(
    val serviceKey: String,
    val dueRule: String,
    val dueDays: Int,
)

/** What `POST /v1/job-templates/seed` did. */
data class SeededJobTemplates(
    val created: List<StoredRecord>,
    val skipped: List<String>,
    val fallbacks: List<RuleFallback>,
)
