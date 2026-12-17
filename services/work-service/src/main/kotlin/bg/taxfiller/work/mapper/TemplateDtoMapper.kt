package bg.taxfiller.work.mapper

import bg.taxfiller.work.dto.TemplateDto
import bg.taxfiller.work.dto.TemplateListDto
import bg.taxfiller.work.dto.TemplateUseDto
import bg.taxfiller.work.dto.TemplateUsesDto
import bg.taxfiller.work.model.StoredTemplate
import bg.taxfiller.work.model.TemplateDetail
import bg.taxfiller.work.model.TemplateText
import bg.taxfiller.work.model.TemplateUse

/** Templates and their uses as the API shows them. */
class TemplateDtoMapper {
    fun template(template: StoredTemplate) =
        TemplateDto(
            template.id,
            template.kind,
            template.name,
            template.status,
            template.version,
            template.content,
            template.content
                .texts()
                .flatMap { TemplateText.fields(it.second) }
                .distinct(),
            template.createdAt,
            template.updatedAt,
            template.createdBy,
        )

    fun detail(detail: TemplateDetail) = template(detail.template).copy(versions = detail.versions)

    fun list(templates: List<StoredTemplate>) = TemplateListDto(templates.map(::template))

    fun uses(uses: List<TemplateUse>) =
        TemplateUsesDto(uses.map { TemplateUseDto(it.templateId, it.version, it.kind, it.targetType, it.targetId, it.usedBy, it.usedAt) })
}
