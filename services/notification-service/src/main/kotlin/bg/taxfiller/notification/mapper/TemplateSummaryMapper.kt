package bg.taxfiller.notification.mapper

import bg.taxfiller.notification.dto.ParamDto
import bg.taxfiller.notification.dto.TemplateSummaryDto
import bg.taxfiller.notification.model.EmailTemplate

/** Template model to the development list entry. */
class TemplateSummaryMapper {
    fun toDto(template: EmailTemplate): TemplateSummaryDto =
        TemplateSummaryDto(
            name = template.name,
            locales = template.bodies.keys.map { it.code },
            params = template.params.values.map { ParamDto(it.name, it.kind.name.lowercase()) },
        )
}
