package bg.taxfiller.notification.service

import bg.taxfiller.notification.model.EmailTemplate
import bg.taxfiller.notification.model.RenderedEmail
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.repository.TemplateRepository

/** Renders templates with their sample parameters, for the development preview. */
class TemplatePreviewService(
    private val templates: TemplateRepository,
    private val validator: ParamValidator,
    private val renderer: TemplateRenderer,
) {
    fun list(): List<EmailTemplate> = templates.all()

    /** Null when the template does not exist. */
    fun preview(
        name: String,
        locale: TemplateLocale,
    ): RenderedEmail? {
        val template = templates.find(name) ?: return null
        return renderer.render(template, locale, validator.validate(template, template.sampleParams()))
    }
}
