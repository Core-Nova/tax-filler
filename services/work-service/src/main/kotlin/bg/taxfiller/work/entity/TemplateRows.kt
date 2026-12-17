package bg.taxfiller.work.entity

import java.time.Instant
import java.util.UUID

/** A row of `firm_template`: the head of a template. */
data class TemplateRow(
    val id: UUID,
    val firmId: UUID,
    val kind: String,
    val name: String,
    val status: String,
    val version: Int,
    val createdAt: Instant,
    val updatedAt: Instant,
    val createdBy: String,
)

/** A row of `firm_template_version`; [content] is the JSON text. */
data class TemplateVersionRow(
    val templateId: UUID,
    val firmId: UUID,
    val version: Int,
    val name: String,
    val content: String,
    val createdAt: Instant,
    val createdBy: String,
)

/** A row of `template_use`. */
data class TemplateUseRow(
    val id: UUID,
    val firmId: UUID,
    val templateId: UUID,
    val version: Int,
    val kind: String,
    val targetType: String,
    val targetId: UUID,
    val usedBy: String,
    val usedAt: Instant,
)
