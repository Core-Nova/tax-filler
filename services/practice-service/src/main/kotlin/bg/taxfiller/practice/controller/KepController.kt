package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.KepData
import bg.taxfiller.practice.dto.KepListParams
import bg.taxfiller.practice.dto.TransitionRequest
import bg.taxfiller.practice.mapper.PageParams
import bg.taxfiller.practice.model.KepKind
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
 * The KEP register (`/v1/keps`): one qualified signature certificate per member or contact, with its expiry;
 * `expiringWithin` lists those that run out within that many days (or already did).
 */
@RestController
@RequestMapping("/keps")
class KepController(
    private val records: RecordEndpoints,
) {
    @GetMapping
    @Requires("client.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: KepListParams,
    ): RecordPage<KepData> {
        val page = PageParams(params.q, params.sort, params.limit, params.cursor)
        val base = records.mapper.query(status = params.status, page = page)
        val query = records.mapper.registerQuery(base, holder = params.holder, expiringWithin = params.expiringWithin)
        return records.list(KepKind, principal, query, KepData::class.java)
    }

    @PostMapping
    @Requires("poa.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: KepData,
    ): ResponseEntity<RecordEnvelope<KepData>> = records.create(KepKind, principal, idempotencyKey, body)

    @GetMapping("/{id}")
    @Requires("client.read", resource = "kep")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<KepData>> = records.get(Target(KepKind, principal, id), KepData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("poa.write", resource = "kep")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<KepData>> = records.edit(Target(KepKind, principal, id), ifMatch, patch, KepData::class.java)

    @DeleteMapping("/{id}")
    @Requires("poa.write", resource = "kep")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(KepKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("poa.write", resource = "kep")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<KepData>> = records.move(Target(KepKind, principal, id), ifMatch, body, KepData::class.java)

    @GetMapping("/{id}/history")
    @Requires("client.read", resource = "kep")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(KepKind, principal, id), limit, cursor)
}
