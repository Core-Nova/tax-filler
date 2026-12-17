package bg.taxfiller.work.service

import bg.taxfiller.work.model.FieldProblem
import bg.taxfiller.work.model.TemplateContent
import bg.taxfiller.work.model.TemplateItem
import bg.taxfiller.work.model.TemplateKinds
import bg.taxfiller.work.model.TemplateText

/**
 * What a template may hold, by kind. A save is refused (400 `validation_failed`, field names and codes only) for a
 * missing or too long text, too many items, a field the engine does not know (`unknown_field`, on the field that holds
 * it) or content of another kind. [normalise] keeps only what the kind uses and trims the texts.
 */
object TemplateRules {
    const val MAX_ITEMS = 50
    const val MAX_ITEM_TEXT = 200
    const val MAX_BODY = 10_000
    const val MAX_NAME = 120
    private const val MAX_DAYS = 365
    private val PRIORITIES = setOf("normal", "urgent")

    fun problems(
        kind: String,
        name: String?,
        content: TemplateContent,
    ): List<FieldProblem> {
        val found = mutableListOf<FieldProblem>()
        if (kind !in TemplateKinds.ALL) found += FieldProblem("kind", "invalid")
        if (name.isNullOrBlank()) found += FieldProblem("name", "required")
        if (name != null && name.trim().length > MAX_NAME) found += FieldProblem("name", "too_long")
        if (kind == TemplateKinds.MESSAGE) found += messageProblems(content) else found += listProblems(kind, content)
        content.texts().forEach { (field, text) ->
            if (TemplateText.unknown(text).isNotEmpty()) found += FieldProblem("content.$field", "unknown_field")
        }
        return found.distinct()
    }

    /** The content as the kind keeps it: texts trimmed, what the kind does not use dropped. */
    fun normalise(
        kind: String,
        content: TemplateContent,
    ): TemplateContent =
        when (kind) {
            TemplateKinds.MESSAGE -> TemplateContent(subject = content.subject?.trim(), body = content.body?.trim())
            TemplateKinds.TASK_LIST -> TemplateContent(items = content.items.orEmpty().map { item(it, tasks = true) })
            TemplateKinds.CHECKLIST -> TemplateContent(items = content.items.orEmpty().map { item(it, tasks = false) })
            else ->
                TemplateContent(
                    title = content.title?.trim()?.ifEmpty { null },
                    dueInDays = content.dueInDays,
                    items = content.items.orEmpty().map { item(it, tasks = false) },
                )
        }

    private fun item(
        item: TemplateItem,
        tasks: Boolean,
    ) = TemplateItem(item.text?.trim(), if (tasks) item.dueInDays else null, if (tasks) item.priority else null)

    private fun messageProblems(content: TemplateContent): List<FieldProblem> {
        val found = mutableListOf<FieldProblem>()
        if (content.subject.isNullOrBlank()) found += FieldProblem("content.subject", "required")
        if ((content.subject?.length ?: 0) > MAX_ITEM_TEXT) found += FieldProblem("content.subject", "too_long")
        if (content.body.isNullOrBlank()) found += FieldProblem("content.body", "required")
        if ((content.body?.length ?: 0) > MAX_BODY) found += FieldProblem("content.body", "too_long")
        if (!content.items.isNullOrEmpty()) found += FieldProblem("content.items", "not_allowed")
        return found
    }

    private fun listProblems(
        kind: String,
        content: TemplateContent,
    ): List<FieldProblem> {
        val found = mutableListOf<FieldProblem>()
        val items = content.items.orEmpty()
        if (items.isEmpty()) found += FieldProblem("content.items", "required")
        if (items.size > MAX_ITEMS) found += FieldProblem("content.items", "too_many")
        if (content.subject != null || content.body != null) found += FieldProblem("content.body", "not_allowed")
        if ((content.title?.length ?: 0) > MAX_ITEM_TEXT) found += FieldProblem("content.title", "too_long")
        if (kind != TemplateKinds.REQUEST_LIST && (content.title != null || content.dueInDays != null)) {
            found += FieldProblem("content.title", "not_allowed")
        }
        if (content.dueInDays != null && content.dueInDays !in -MAX_DAYS..MAX_DAYS) found += FieldProblem("content.dueInDays", "invalid")
        items.forEachIndexed { i, item -> found += itemProblems(kind, i, item) }
        return found
    }

    private fun itemProblems(
        kind: String,
        index: Int,
        item: TemplateItem,
    ): List<FieldProblem> {
        val at = "content.items.$index"
        val found = mutableListOf<FieldProblem>()
        if (item.text.isNullOrBlank()) found += FieldProblem("$at.text", "required")
        if ((item.text?.length ?: 0) > MAX_ITEM_TEXT) found += FieldProblem("$at.text", "too_long")
        if (kind != TemplateKinds.TASK_LIST && (item.dueInDays != null || item.priority != null)) found += FieldProblem(at, "not_allowed")
        if (item.dueInDays != null && item.dueInDays !in -MAX_DAYS..MAX_DAYS) found += FieldProblem("$at.dueInDays", "invalid")
        if (item.priority != null && item.priority !in PRIORITIES) found += FieldProblem("$at.priority", "invalid")
        return found
    }
}
