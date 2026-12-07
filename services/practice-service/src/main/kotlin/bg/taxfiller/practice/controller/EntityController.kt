package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.EntityData
import bg.taxfiller.practice.dto.EntityListParams
import bg.taxfiller.practice.dto.TransitionRequest
import bg.taxfiller.practice.mapper.PageParams
import bg.taxfiller.practice.model.EntityKind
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

/** Companies and people of a client group (`/v1/entities`). */
@RestController
@RequestMapping("/entities")
class EntityController(
    private val records: RecordEndpoints,
) {
    @GetMapping
    @Requires("client.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: EntityListParams,
    ): RecordPage<EntityData> {
        val page = PageParams(params.q, params.sort, params.limit, params.cursor)
        val query = records.mapper.query(status = params.status, client = params.client, page = page)
        return records.list(EntityKind, principal, query, EntityData::class.java)
    }

    @PostMapping
    @Requires("client.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: EntityData,
    ): ResponseEntity<RecordEnvelope<EntityData>> = records.create(EntityKind, principal, idempotencyKey, body)

    @GetMapping("/{id}")
    @Requires("client.read", resource = "entity")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<EntityData>> = records.get(Target(EntityKind, principal, id), EntityData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("client.write", resource = "entity")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<EntityData>> = records.edit(Target(EntityKind, principal, id), ifMatch, patch, EntityData::class.java)

    @DeleteMapping("/{id}")
    @Requires("client.write", resource = "entity")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(EntityKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("client.write", resource = "entity")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<EntityData>> = records.move(Target(EntityKind, principal, id), ifMatch, body, EntityData::class.java)

    @GetMapping("/{id}/history")
    @Requires("client.read", resource = "entity")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(EntityKind, principal, id), limit, cursor)
}
