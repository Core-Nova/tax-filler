package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.PoaData
import bg.taxfiller.practice.dto.PoaListParams
import bg.taxfiller.practice.dto.TransitionRequest
import bg.taxfiller.practice.mapper.PageParams
import bg.taxfiller.practice.model.PoaKind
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
 * Powers of attorney (`/v1/poas`), with their signing, registration and expiry dates; `expiringWithin` lists those
 * that run out within that many days (or already did).
 */
@RestController
@RequestMapping("/poas")
class PoaController(
    private val records: RecordEndpoints,
) {
    @GetMapping
    @Requires("client.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: PoaListParams,
    ): RecordPage<PoaData> {
        val page = PageParams(params.q, params.sort, params.limit, params.cursor)
        val base = records.mapper.query(status = params.status, client = params.client, entity = params.entity, page = page)
        val query = records.mapper.registerQuery(base, expiringWithin = params.expiringWithin)
        return records.list(PoaKind, principal, query, PoaData::class.java)
    }

    @PostMapping
    @Requires("poa.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: PoaData,
    ): ResponseEntity<RecordEnvelope<PoaData>> = records.create(PoaKind, principal, idempotencyKey, body)

    @GetMapping("/{id}")
    @Requires("client.read", resource = "poa")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<PoaData>> = records.get(Target(PoaKind, principal, id), PoaData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("poa.write", resource = "poa")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<PoaData>> = records.edit(Target(PoaKind, principal, id), ifMatch, patch, PoaData::class.java)

    @DeleteMapping("/{id}")
    @Requires("poa.write", resource = "poa")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(PoaKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("poa.write", resource = "poa")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<PoaData>> = records.move(Target(PoaKind, principal, id), ifMatch, body, PoaData::class.java)

    @GetMapping("/{id}/history")
    @Requires("client.read", resource = "poa")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(PoaKind, principal, id), limit, cursor)
}
