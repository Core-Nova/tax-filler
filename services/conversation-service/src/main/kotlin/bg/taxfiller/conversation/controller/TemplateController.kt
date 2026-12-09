package bg.taxfiller.conversation.controller

import bg.taxfiller.conversation.dto.TemplateData
import bg.taxfiller.conversation.dto.TemplateListParams
import bg.taxfiller.conversation.dto.TransitionRequest
import bg.taxfiller.conversation.mapper.PageParams
import bg.taxfiller.conversation.model.RecordFilters
import bg.taxfiller.conversation.model.TemplateKind
import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import com.fasterxml.jackson.databind.JsonNode
import jakarta.validation.Valid
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * Message templates and snippets (`/v1/templates`): every member reads them (`firm.read`: every member writes e-mail),
 * only `firm.manage` creates, edits, publishes, archives and deletes them.
 */
@RestController
@RequestMapping("/templates")
class TemplateController(
    private val records: RecordEndpoints,
) {
    @GetMapping
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: TemplateListParams,
    ): RecordPage<TemplateData> {
        val filters = RecordFilters(kind = params.kind, category = params.category)
        val query = records.mapper.query(params.status, filters, PageParams(params.q, params.sort, params.limit, params.cursor))
        return records.list(TemplateKind, principal, query, TemplateData::class.java)
    }

    @PostMapping
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: TemplateData,
    ): ResponseEntity<RecordEnvelope<TemplateData>> = records.create(TemplateKind, principal, idempotencyKey, body)

    @GetMapping("/{id}")
    @Requires("firm.read", resource = "template")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<TemplateData>> = records.get(Target(TemplateKind, principal, id), TemplateData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("firm.manage", resource = "template")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<TemplateData>> =
        records.edit(Target(TemplateKind, principal, id), ifMatch, patch, TemplateData::class.java)

    @DeleteMapping("/{id}")
    @Requires("firm.manage", resource = "template")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(TemplateKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("firm.manage", resource = "template")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<TemplateData>> =
        records.move(Target(TemplateKind, principal, id), ifMatch, body, TemplateData::class.java)

    @GetMapping("/{id}/history")
    @Requires("firm.read", resource = "template")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(TemplateKind, principal, id), limit, cursor)
}
