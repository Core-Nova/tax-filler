package bg.taxfiller.work.model

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Instant
import java.util.UUID

/** The kinds of firm template (AF38). */
object TemplateKinds {
    const val TASK_LIST = "task_list"
    const val CHECKLIST = "checklist"
    const val MESSAGE = "message"
    const val REQUEST_LIST = "request_list"

    val ALL: Set<String> = linkedSetOf(TASK_LIST, CHECKLIST, MESSAGE, REQUEST_LIST)

    /** The kinds whose content is a list of items. */
    val LISTS: Set<String> = linkedSetOf(TASK_LIST, CHECKLIST, REQUEST_LIST)
}

/** The statuses of a template: an archived one is kept (jobs keep their version) but is not offered for use. */
object TemplateStatus {
    const val ACTIVE = "active"
    const val ARCHIVED = "archived"
}

/** One item of a list template: a task, a checklist step or a document asked for. Text may hold fields. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class TemplateItem(
    val text: String? = null,
    /** Tasks: days from the job's due date (negative: before), else from today. */
    val dueInDays: Int? = null,
    /** Tasks: `normal` or `urgent`. */
    val priority: String? = null,
)

/**
 * What a template holds, by kind: a message has [subject] and [body]; a list has [items]; a request list also an
 * optional request [title] and [dueInDays] (from today). Every text may hold `{field}` placeholders ([TemplateText]).
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class TemplateContent(
    val subject: String? = null,
    val body: String? = null,
    val title: String? = null,
    val dueInDays: Int? = null,
    val items: List<TemplateItem>? = null,
) {
    /** Every text of the content, with the name of the field it sits in (for the field check). */
    fun texts(): List<Pair<String, String>> =
        listOfNotNull(subject?.let { "subject" to it }, body?.let { "body" to it }, title?.let { "title" to it }) +
            items.orEmpty().mapIndexedNotNull { i, item -> item.text?.let { "items.$i.text" to it } }
}

/** A template as stored: the head (current version, status) and the content of that version. */
data class StoredTemplate(
    val id: UUID,
    val firmId: UUID,
    val kind: String,
    val name: String,
    val status: String,
    val version: Int,
    val content: TemplateContent,
    val createdAt: Instant,
    val updatedAt: Instant,
    val createdBy: String,
)

/** One version of a template: edits never change a version, they add one. */
data class TemplateVersion(
    val templateId: UUID,
    val version: Int,
    val name: String,
    val content: TemplateContent,
    val createdAt: Instant,
    val createdBy: String,
)

/** The version of a template a job (or request) was made from. */
data class TemplateUse(
    val id: UUID,
    val templateId: UUID,
    val version: Int,
    val kind: String,
    val targetType: String,
    val targetId: UUID,
    val usedBy: String,
    val usedAt: Instant,
)

/** What a template made when it was applied to a job: the ids of tasks (or the request), or the steps added. */
data class AppliedTemplate(
    val templateId: UUID,
    val version: Int,
    val kind: String,
    val taskIds: List<UUID> = emptyList(),
    val requestId: UUID? = null,
    val stepsAdded: Int = 0,
    val missing: List<String> = emptyList(),
)

/** Values for the fields a caller knows (names from practice-service and identity); the job's come from the job. */
data class TemplateContext(
    val values: Map<String, String> = emptyMap(),
)

/** A template with its fields filled, whatever its kind; [unknown] only when a draft is previewed. */
data class RenderedTemplate(
    val kind: String,
    val subject: String? = null,
    val body: String? = null,
    val bodyHtml: String? = null,
    val title: String? = null,
    val items: List<String> = emptyList(),
    val missing: List<String> = emptyList(),
    val unknown: List<String> = emptyList(),
)

/** A template with all its versions (newest first). */
data class TemplateDetail(
    val template: StoredTemplate,
    val versions: List<TemplateVersion>,
)

/** What a list of templates is filtered by. */
data class TemplateFilter(
    val kind: String? = null,
    val status: String? = null,
    val q: String? = null,
)
