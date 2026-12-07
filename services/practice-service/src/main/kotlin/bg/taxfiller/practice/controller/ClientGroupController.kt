package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.BulkRequest
import bg.taxfiller.practice.dto.BulkResult
import bg.taxfiller.practice.dto.ClientGroupData
import bg.taxfiller.practice.dto.ClientGroupListParams
import bg.taxfiller.practice.dto.TransitionRequest
import bg.taxfiller.practice.mapper.PageParams
import bg.taxfiller.practice.model.ClientGroupKind
import bg.taxfiller.practice.service.ClientBulkService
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

/** Client groups (`/v1/clients`): list, create, read, edit, offboard and take back, history, bulk assignment. Never deleted. */
@RestController
@RequestMapping("/clients")
class ClientGroupController(
    private val records: RecordEndpoints,
    private val bulk: ClientBulkService,
) {
    @GetMapping
    @Requires("client.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: ClientGroupListParams,
    ): RecordPage<ClientGroupData> {
        val page = PageParams(params.q, params.sort, params.limit, params.cursor)
        val query = records.mapper.query(status = params.status, assignee = params.assignee, page = page)
        return records.list(ClientGroupKind, principal, query, ClientGroupData::class.java)
    }

    @PostMapping
    @Requires("client.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: ClientGroupData,
    ): ResponseEntity<RecordEnvelope<ClientGroupData>> = records.create(ClientGroupKind, principal, idempotencyKey, body)

    @GetMapping("/{id}")
    @Requires("client.read", resource = "client")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<ClientGroupData>> = records.get(Target(ClientGroupKind, principal, id), ClientGroupData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("client.write", resource = "client")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<ClientGroupData>> =
        records.edit(Target(ClientGroupKind, principal, id), ifMatch, patch, ClientGroupData::class.java)

    @PostMapping("/{id}/transitions")
    @Requires("client.offboard", resource = "client")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<ClientGroupData>> =
        records.move(Target(ClientGroupKind, principal, id), ifMatch, body, ClientGroupData::class.java)

    @GetMapping("/{id}/history")
    @Requires("client.read", resource = "client")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(ClientGroupKind, principal, id), limit, cursor)

    @PostMapping("/bulk")
    @Requires("client.assign", resource = ResourceTypes.ACTIVE_FIRM)
    fun bulk(
        principal: Principal,
        @Valid @RequestBody body: BulkRequest,
    ): BulkResult {
        val caller = records.mapper.caller(principal)
        return records.mapper.bulk(bulk.run(caller, body.ids.orEmpty(), body.action.orEmpty(), body.input.orEmpty()))
    }
}
