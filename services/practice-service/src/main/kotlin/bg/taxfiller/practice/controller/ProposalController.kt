package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.ProposalData
import bg.taxfiller.practice.dto.ProposalListParams
import bg.taxfiller.practice.dto.SendProposalRequest
import bg.taxfiller.practice.dto.TransitionRequest
import bg.taxfiller.practice.mapper.PageParams
import bg.taxfiller.practice.model.ProposalKind
import bg.taxfiller.practice.service.ProposalSendService
import bg.taxfiller.practice.service.ProposalSigningService
import bg.taxfiller.practice.service.SendCommand
import bg.taxfiller.practice.service.SignCallbackCommand
import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import com.fasterxml.jackson.databind.JsonNode
import jakarta.validation.Valid
import org.springframework.http.MediaType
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

/** Proposals and engagement letters (`/v1/proposals`), sent for e-signature and signed through the provider callback. */
@RestController
@RequestMapping("/proposals")
class ProposalController(
    private val records: RecordEndpoints,
    private val sending: ProposalSendService,
    private val signing: ProposalSigningService,
) {
    @GetMapping
    @Requires("client.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: ProposalListParams,
    ): RecordPage<ProposalData> {
        val page = PageParams(params.q, params.sort, params.limit, params.cursor)
        val query = records.mapper.query(status = params.status, client = params.client, assignee = params.assignee, page = page)
        return records.list(ProposalKind, principal, query, ProposalData::class.java)
    }

    @PostMapping
    @Requires("proposal.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: ProposalData,
    ): ResponseEntity<RecordEnvelope<ProposalData>> = records.create(ProposalKind, principal, idempotencyKey, body)

    @GetMapping("/{id}")
    @Requires("client.read", resource = "proposal")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<ProposalData>> = records.get(Target(ProposalKind, principal, id), ProposalData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("proposal.write", resource = "proposal")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<ProposalData>> =
        records.edit(Target(ProposalKind, principal, id), ifMatch, patch, ProposalData::class.java)

    @DeleteMapping("/{id}")
    @Requires("proposal.write", resource = "proposal")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(ProposalKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("proposal.write", resource = "proposal")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<ProposalData>> =
        records.move(Target(ProposalKind, principal, id), ifMatch, body, ProposalData::class.java)

    @GetMapping("/{id}/history")
    @Requires("client.read", resource = "proposal")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(ProposalKind, principal, id), limit, cursor)

    @PostMapping("/{id}/send")
    @Requires("proposal.write", resource = "proposal")
    fun send(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody(required = false) body: SendProposalRequest?,
    ): ResponseEntity<RecordEnvelope<ProposalData>> {
        val command = SendCommand(ifMatch, body?.message, body?.channel ?: DEFAULT_CHANNEL)
        return records.ok(sending.send(records.mapper.caller(principal), id, command), ProposalData::class.java)
    }

    /** The provider's callback: no token; the body is taken as sent, since the signature covers its exact bytes. */
    @PostMapping("/{id}/sign-callback", consumes = [MediaType.APPLICATION_JSON_VALUE])
    @NoPermission("provider callback, signature checked")
    fun signCallback(
        @PathVariable id: UUID,
        @RequestHeader("X-Signature", required = false) signature: String?,
        @RequestBody body: ByteArray,
    ): ResponseEntity<Void> {
        signing.callback(SignCallbackCommand(id, body, signature))
        return ResponseEntity.noContent().build()
    }

    private companion object {
        const val DEFAULT_CHANNEL = "portal"
    }
}
