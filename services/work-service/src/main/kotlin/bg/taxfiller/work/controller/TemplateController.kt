package bg.taxfiller.work.controller

import bg.taxfiller.records.IfMatch
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.work.dto.TemplateDto
import bg.taxfiller.work.dto.TemplateEdit
import bg.taxfiller.work.dto.TemplateFieldsDto
import bg.taxfiller.work.dto.TemplateInput
import bg.taxfiller.work.dto.TemplateListDto
import bg.taxfiller.work.dto.TemplateListParams
import bg.taxfiller.work.dto.TemplatePreviewInput
import bg.taxfiller.work.dto.TemplateUseInput
import bg.taxfiller.work.dto.TemplateUsesDto
import bg.taxfiller.work.mapper.RecordDtoMapper
import bg.taxfiller.work.mapper.TemplateDtoMapper
import bg.taxfiller.work.model.AppliedTemplate
import bg.taxfiller.work.model.RenderedTemplate
import bg.taxfiller.work.model.TemplateContext
import bg.taxfiller.work.model.TemplateFields
import bg.taxfiller.work.model.TemplateFilter
import bg.taxfiller.work.model.TemplateVersion
import bg.taxfiller.work.service.TemplateApplyService
import bg.taxfiller.work.service.TemplateLibraryService
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * The firm's templates library (`/v1/templates`, behind `firm.templates`): every member reads and previews
 * (`firm.read`), `firm.manage` writes. Using a template on a job is decided on the job (`job.write`, `job.read`).
 */
@RestController
@RequestMapping
class TemplateController(
    private val library: TemplateLibraryService,
    private val apply: TemplateApplyService,
    private val mapper: RecordDtoMapper,
    private val templates: TemplateDtoMapper,
) {
    @GetMapping("/templates")
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: TemplateListParams,
    ): TemplateListDto =
        templates.list(library.list(mapper.caller(principal), TemplateFilter(params.kind, params.status, params.q?.take(Q_MAX))))

    @GetMapping("/templates/fields")
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun fields(principal: Principal): TemplateFieldsDto = TemplateFieldsDto(TemplateFields.ALL)

    @GetMapping("/templates/uses")
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun uses(
        principal: Principal,
        @RequestParam target: UUID,
    ): TemplateUsesDto = templates.uses(apply.uses(mapper.caller(principal), target))

    @PostMapping("/templates")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @Valid @RequestBody body: TemplateInput,
    ): ResponseEntity<TemplateDto> {
        val made = library.create(mapper.caller(principal), body.kind!!, body.name, body.content!!)
        return ResponseEntity.status(HttpStatus.CREATED).eTag(IfMatch.etag(made.version)).body(templates.template(made))
    }

    @PostMapping("/templates/seed")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun seed(principal: Principal): ResponseEntity<TemplateListDto> =
        ResponseEntity.status(HttpStatus.CREATED).body(templates.list(library.seed(mapper.caller(principal))))

    @PostMapping("/templates/preview")
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun preview(
        principal: Principal,
        @Valid @RequestBody body: TemplatePreviewInput,
    ): RenderedTemplate = library.preview(mapper.caller(principal), body.kind!!, body.content!!, TemplateContext(body.context.orEmpty()))

    @GetMapping("/templates/{id}")
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<TemplateDto> {
        val detail = templates.detail(library.get(mapper.caller(principal), id))
        return ResponseEntity.ok().eTag(IfMatch.etag(detail.version)).body(detail)
    }

    @PutMapping("/templates/{id}")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TemplateEdit,
    ): ResponseEntity<TemplateDto> {
        val saved = library.update(mapper.caller(principal), id, ifMatch, body.name, body.content!!)
        return ResponseEntity.ok().eTag(IfMatch.etag(saved.version)).body(templates.template(saved))
    }

    @GetMapping("/templates/{id}/versions/{version}")
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun version(
        principal: Principal,
        @PathVariable id: UUID,
        @PathVariable version: Int,
    ): TemplateVersion = library.version(mapper.caller(principal), id, version)

    @PostMapping("/templates/{id}/archive")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun archive(
        principal: Principal,
        @PathVariable id: UUID,
    ): TemplateDto = templates.template(library.archive(mapper.caller(principal), id))

    @PostMapping("/templates/{id}/restore")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun restore(
        principal: Principal,
        @PathVariable id: UUID,
    ): TemplateDto = templates.template(library.restore(mapper.caller(principal), id))

    @PostMapping("/templates/{id}/render")
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun render(
        principal: Principal,
        @PathVariable id: UUID,
        @Valid @RequestBody body: TemplateUseInput,
    ): RenderedTemplate = apply.render(mapper.caller(principal), id, body.version, null, TemplateContext(body.context.orEmpty()))

    @PostMapping("/jobs/{jobId}/templates/{templateId}/render")
    @Requires("job.read", resource = "job", idParam = "jobId")
    fun renderForJob(
        principal: Principal,
        @PathVariable jobId: UUID,
        @PathVariable templateId: UUID,
        @Valid @RequestBody body: TemplateUseInput,
    ): RenderedTemplate = apply.render(mapper.caller(principal), templateId, body.version, jobId, TemplateContext(body.context.orEmpty()))

    @PostMapping("/jobs/{jobId}/templates/{templateId}/apply")
    @Requires("job.write", resource = "job", idParam = "jobId")
    fun applyToJob(
        principal: Principal,
        @PathVariable jobId: UUID,
        @PathVariable templateId: UUID,
        @Valid @RequestBody body: TemplateUseInput,
    ): ResponseEntity<AppliedTemplate> =
        ResponseEntity
            .status(HttpStatus.CREATED)
            .body(apply.apply(mapper.caller(principal), jobId, templateId, body.version, TemplateContext(body.context.orEmpty())))

    private companion object {
        const val Q_MAX = 100
    }
}
