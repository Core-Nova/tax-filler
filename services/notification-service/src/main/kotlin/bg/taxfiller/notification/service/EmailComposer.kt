package bg.taxfiller.notification.service

import bg.taxfiller.notification.model.EmailRequest
import bg.taxfiller.notification.model.OutgoingEmail
import bg.taxfiller.notification.model.RefusalCode
import bg.taxfiller.notification.model.RefusedException
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.repository.TemplateRepository

/** Turns a request into a finished email, or refuses it: unknown template, locale, recipient or parameter. */
class EmailComposer(
    private val templates: TemplateRepository,
    private val validator: ParamValidator,
    private val renderer: TemplateRenderer,
) {
    fun compose(request: EmailRequest): OutgoingEmail {
        val template = templates.find(request.template) ?: throw RefusedException(RefusalCode.UNKNOWN_TEMPLATE)
        val locale = TemplateLocale.fromCode(request.locale) ?: throw RefusedException(RefusalCode.UNSUPPORTED_LOCALE)
        if (!RECIPIENT.matches(request.email)) throw RefusedException(RefusalCode.INVALID_RECIPIENT)
        val rendered = renderer.render(template, locale, validator.validate(template, request.params))
        return OutgoingEmail(
            request.email,
            rendered.subject,
            rendered.html,
            rendered.text,
            template.category,
            attachments = request.attachments,
        )
    }

    private companion object {
        /** One plain address: no spaces, commas or angle brackets that could add recipients or headers. */
        val RECIPIENT = Regex("^[^\\s@,;<>\"]{1,64}@[^\\s@,;<>\"]{1,255}$")
    }
}
