package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.EngagementData
import bg.taxfiller.practice.dto.EngagementListParams
import bg.taxfiller.practice.dto.TransitionRequest
import bg.taxfiller.practice.mapper.PageParams
import bg.taxfiller.practice.model.EngagementKind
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

/** Engagements, entity x service x period x fee (`/v1/engagements`). */
@RestController
@RequestMapping("/engagements")
class EngagementController(
    private val records: RecordEndpoints,
) {
    @GetMapping
    @Requires("client.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: EngagementListParams,
    ): RecordPage<EngagementData> {
        val page = PageParams(params.q, params.sort, params.limit, params.cursor)
        val query = records.mapper.query(status = params.status, client = params.client, entity = params.entity, page = page)
        return records.list(EngagementKind, principal, query, EngagementData::class.java)
    }

    @PostMapping
    @Requires("client.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: EngagementData,
    ): ResponseEntity<RecordEnvelope<EngagementData>> = records.create(EngagementKind, principal, idempotencyKey, body)

    @GetMapping("/{id}")
    @Requires("client.read", resource = "engagement")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<EngagementData>> = records.get(Target(EngagementKind, principal, id), EngagementData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("client.write", resource = "engagement")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<EngagementData>> =
        records.edit(Target(EngagementKind, principal, id), ifMatch, patch, EngagementData::class.java)

    @DeleteMapping("/{id}")
    @Requires("client.write", resource = "engagement")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(EngagementKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("client.write", resource = "engagement")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<EngagementData>> =
        records.move(Target(EngagementKind, principal, id), ifMatch, body, EngagementData::class.java)

    @GetMapping("/{id}/history")
    @Requires("client.read", resource = "engagement")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(EngagementKind, principal, id), limit, cursor)
}
