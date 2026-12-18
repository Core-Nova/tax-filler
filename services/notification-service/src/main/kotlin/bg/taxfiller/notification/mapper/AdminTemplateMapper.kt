package bg.taxfiller.notification.mapper

import bg.taxfiller.notification.dto.AdminParamDto
import bg.taxfiller.notification.dto.AdminTemplateDto
import bg.taxfiller.notification.dto.AdminTemplatePreviewDto
import bg.taxfiller.notification.dto.AdminTestSendDto
import bg.taxfiller.notification.model.EmailTemplate
import bg.taxfiller.notification.model.RenderedEmail
import bg.taxfiller.notification.model.TemplateLocale

/** Template model to the admin screens' shapes. Pure. */
class AdminTemplateMapper {
    fun toDto(template: EmailTemplate): AdminTemplateDto =
        AdminTemplateDto(
            name = template.name,
            category = template.category.code,
            locales = template.bodies.keys.map { it.code },
            params = template.params.values.map { AdminParamDto(it.name, it.kind.name.lowercase(), it.sample) },
        )

    fun toDto(
        name: String,
        locale: TemplateLocale,
        rendered: RenderedEmail,
    ): AdminTemplatePreviewDto = AdminTemplatePreviewDto(name, locale.code, rendered.subject, rendered.html, rendered.text)

    fun sent(
        name: String,
        locale: TemplateLocale,
    ): AdminTestSendDto = AdminTestSendDto(name, locale.code, "sent")
}
