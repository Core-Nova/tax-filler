package bg.taxfiller.work.dto

import bg.taxfiller.work.model.TemplateContent
import bg.taxfiller.work.model.TemplateField
import bg.taxfiller.work.model.TemplateVersion
import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import java.time.Instant
import java.util.UUID

/** `GET /v1/templates`. */
data class TemplateListParams(
    val kind: String? = null,
    val status: String? = null,
    val q: String? = null,
)

/** `TemplateInput`: a new template; its first version is [content]. */
data class TemplateInput(
    @field:NotBlank val kind: String? = null,
    @field:NotBlank @field:Size(max = 120) val name: String? = null,
    @field:NotNull @field:Valid val content: TemplateContent? = null,
)

/** `TemplateEdit`: the new name and content; they become the next version. */
data class TemplateEdit(
    @field:NotBlank @field:Size(max = 120) val name: String? = null,
    @field:NotNull @field:Valid val content: TemplateContent? = null,
)

/** `TemplatePreviewInput`: a draft not yet saved, filled with the names the editor knows. */
data class TemplatePreviewInput(
    @field:NotBlank val kind: String? = null,
    @field:NotNull @field:Valid val content: TemplateContent? = null,
    @field:Size(max = 20) val context: Map<String, String>? = null,
)

/** `TemplateUseInput`: which version (default the current one) and the values of the context fields. */
data class TemplateUseInput(
    val version: Int? = null,
    @field:Size(max = 20) val context: Map<String, String>? = null,
)

/** `Template`: the head and the content of its current version; [versions] only on a single read. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class TemplateDto(
    val id: UUID,
    val kind: String,
    val name: String,
    val status: String,
    val version: Int,
    val content: TemplateContent,
    val fields: List<String>,
    val createdAt: Instant,
    val updatedAt: Instant,
    val createdBy: String,
    val versions: List<TemplateVersion>? = null,
)

/** `TemplateList`. */
data class TemplateListDto(
    val items: List<TemplateDto>,
)

/** `TemplateFields`: what a template may use. */
data class TemplateFieldsDto(
    val fields: List<TemplateField>,
)

/** `TemplateUses`: the template versions a job or request was made from. */
data class TemplateUsesDto(
    val items: List<TemplateUseDto>,
)

/** `TemplateUse`. */
data class TemplateUseDto(
    val templateId: UUID,
    val version: Int,
    val kind: String,
    val targetType: String,
    val targetId: UUID,
    val usedBy: String,
    val usedAt: Instant,
)
