package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.PortalAccessData
import bg.taxfiller.practice.dto.StatusClientListParams
import bg.taxfiller.practice.dto.TransitionRequest
import bg.taxfiller.practice.mapper.PageParams
import bg.taxfiller.practice.model.PortalAccessKind
import bg.taxfiller.practice.service.PortalInviteService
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

/** Portal access (`/v1/portal-access`): a contact linked to their identity account, with entities and rights. */
@RestController
@RequestMapping("/portal-access")
class PortalAccessController(
    private val records: RecordEndpoints,
    private val invitations: PortalInviteService,
) {
    @GetMapping
    @Requires("client.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: StatusClientListParams,
    ): RecordPage<PortalAccessData> {
        val page = PageParams(params.q, params.sort, params.limit, params.cursor)
        val query = records.mapper.query(status = params.status, client = params.client, page = page)
        return records.list(PortalAccessKind, principal, query, PortalAccessData::class.java)
    }

    @PostMapping
    @Requires("client.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: PortalAccessData,
    ): ResponseEntity<RecordEnvelope<PortalAccessData>> = records.create(PortalAccessKind, principal, idempotencyKey, body)

    @GetMapping("/{id}")
    @Requires("client.read", resource = "portal_access")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<PortalAccessData>> = records.get(Target(PortalAccessKind, principal, id), PortalAccessData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("client.write", resource = "portal_access")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<PortalAccessData>> =
        records.edit(Target(PortalAccessKind, principal, id), ifMatch, patch, PortalAccessData::class.java)

    @DeleteMapping("/{id}")
    @Requires("client.write", resource = "portal_access")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(PortalAccessKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("client.write", resource = "portal_access")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<PortalAccessData>> =
        records.move(Target(PortalAccessKind, principal, id), ifMatch, body, PortalAccessData::class.java)

    /** Mails the contact an invitation (again); their acceptance activates the access. */
    @PostMapping("/{id}/invite")
    @Requires("client.write", resource = "portal_access")
    fun invite(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<RecordEnvelope<PortalAccessData>> =
        records.ok(invitations.invite(records.mapper.caller(principal), id, ifMatch), PortalAccessData::class.java)

    @GetMapping("/{id}/history")
    @Requires("client.read", resource = "portal_access")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(PortalAccessKind, principal, id), limit, cursor)
}
