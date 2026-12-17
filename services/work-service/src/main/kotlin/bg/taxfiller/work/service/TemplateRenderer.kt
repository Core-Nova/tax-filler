package bg.taxfiller.work.service

import bg.taxfiller.work.model.RenderedTemplate
import bg.taxfiller.work.model.TemplateContent
import bg.taxfiller.work.model.TemplateContext
import bg.taxfiller.work.model.TemplateFields
import bg.taxfiller.work.model.TemplateKinds
import bg.taxfiller.work.model.TemplateText
import java.time.LocalDate

/** The values of the fields the service knows from a job (`job.*`, `deadline`) and the date, [TemplateFields.SOURCE_JOB]. */
data class JobFacts(
    val title: String?,
    val period: String?,
    val serviceKey: String?,
    val due: LocalDate?,
)

/**
 * Fills the fields of a template's content (AF38). The job's fields come from the job and the date from the clock;
 * the caller's [TemplateContext] may only fill the context fields (names that live in other services), whatever else
 * it names is ignored, so a caller cannot overwrite what the job says. A field without a value stays as written and is
 * listed in `missing`. No code runs and no value is read twice ([TemplateText]).
 */
class TemplateRenderer {
    fun values(
        job: JobFacts?,
        context: TemplateContext,
        today: LocalDate,
    ): Map<String, String> {
        val values = linkedMapOf<String, String>()
        context.values
            .filterKeys { it in TemplateFields.FROM_CONTEXT }
            .forEach { (key, value) -> TemplateText.clean(value).takeIf { it.isNotEmpty() }?.let { values[key] = it } }
        values["today"] = today.toString()
        job?.title?.let { values["job.title"] = TemplateText.clean(it) }
        job?.period?.let { values["job.period"] = it }
        job?.serviceKey?.let { values["job.service"] = it }
        job?.due?.let { values["deadline"] = it.toString() }
        return values
    }

    fun render(
        kind: String,
        content: TemplateContent,
        values: Map<String, String>,
    ): RenderedTemplate {
        val missing = linkedSetOf<String>()
        val unknown = linkedSetOf<String>()
        content.texts().forEach { (_, text) -> unknown += TemplateText.unknown(text) }
        val subject = content.subject?.let { TemplateText.render(it, values) }
        val body = content.body?.let { TemplateText.render(it, values) }
        val title = content.title?.let { TemplateText.render(it, values) }
        val items = content.items.orEmpty().map { TemplateText.render(it.text.orEmpty(), values) }
        listOfNotNull(subject, body, title).plus(items).forEach { missing += it.missing }
        return RenderedTemplate(
            kind = kind,
            subject = subject?.text,
            body = body?.text,
            bodyHtml = body?.html,
            title = title?.text,
            items = if (kind in TemplateKinds.LISTS) items.map { it.text } else emptyList(),
            missing = missing.toList(),
            unknown = unknown.toList(),
        )
    }
}
