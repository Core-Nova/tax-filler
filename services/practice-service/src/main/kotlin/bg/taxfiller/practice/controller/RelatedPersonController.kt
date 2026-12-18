package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.ClientEntityListParams
import bg.taxfiller.practice.dto.RelatedPersonData
import bg.taxfiller.practice.dto.TransitionRequest
import bg.taxfiller.practice.mapper.PageParams
import bg.taxfiller.practice.model.RelatedPersonKind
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

/** People related to a client group (`/v1/related-people`, AF39, flag `firm.crm`); removing a link deletes it. */
@RestController
@RequestMapping("/related-people")
class RelatedPersonController(
    private val records: RecordEndpoints,
) {
    @GetMapping
    @Requires("client.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: ClientEntityListParams,
    ): RecordPage<RelatedPersonData> {
        val page = PageParams(params.q, params.sort, params.limit, params.cursor)
        val query = records.mapper.query(client = params.client, entity = params.entity, page = page)
        return records.list(RelatedPersonKind, principal, query, RelatedPersonData::class.java)
    }

    @PostMapping
    @Requires("client.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: RelatedPersonData,
    ): ResponseEntity<RecordEnvelope<RelatedPersonData>> = records.create(RelatedPersonKind, principal, idempotencyKey, body)

    @GetMapping("/{id}")
    @Requires("client.read", resource = "related_person")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<RelatedPersonData>> =
        records.get(Target(RelatedPersonKind, principal, id), RelatedPersonData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("client.write", resource = "related_person")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<RelatedPersonData>> =
        records.edit(Target(RelatedPersonKind, principal, id), ifMatch, patch, RelatedPersonData::class.java)

    @DeleteMapping("/{id}")
    @Requires("client.write", resource = "related_person")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(RelatedPersonKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("client.write", resource = "related_person")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<RelatedPersonData>> =
        records.move(Target(RelatedPersonKind, principal, id), ifMatch, body, RelatedPersonData::class.java)

    @GetMapping("/{id}/history")
    @Requires("client.read", resource = "related_person")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(RelatedPersonKind, principal, id), limit, cursor)
}
