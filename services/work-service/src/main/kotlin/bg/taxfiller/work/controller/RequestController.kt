package bg.taxfiller.work.controller

import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.work.dto.ItemReceivedInput
import bg.taxfiller.work.dto.RejectInput
import bg.taxfiller.work.dto.RequestData
import bg.taxfiller.work.dto.RequestListParams
import bg.taxfiller.work.dto.TransitionRequest
import bg.taxfiller.work.mapper.PageParams
import bg.taxfiller.work.model.LineMoves
import bg.taxfiller.work.model.RecordFilters
import bg.taxfiller.work.model.RequestKind
import bg.taxfiller.work.service.LineCommand
import bg.taxfiller.work.service.LineInput
import bg.taxfiller.work.service.RequestItemService
import bg.taxfiller.work.service.RequestLineService
import com.fasterxml.jackson.databind.JsonNode
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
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
 * Document requests (`/v1/requests`): the record pattern, an item received and a reminder to the client; AF58 (flag
 * `portal.return_documents`) the firm accepts a line's file, sends it back with a reason, or reopens the line.
 */
@RestController
@RequestMapping("/requests")
class RequestController(
    private val records: RecordEndpoints,
    private val items: RequestItemService,
    private val lines: RequestLineService,
) {
    @GetMapping
    @Requires("job.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: RequestListParams,
    ): RecordPage<RequestData> {
        val filters = RecordFilters(client = params.client, entity = params.entity, assignee = params.assignee?.toString())
        val query = records.mapper.query(params.status, filters, PageParams(params.q, params.sort, params.limit, params.cursor))
        return records.list(RequestKind, principal, query, RequestData::class.java)
    }

    @PostMapping
    @Requires("job.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: RequestData,
    ): ResponseEntity<RecordEnvelope<RequestData>> = records.create(RequestKind, principal, idempotencyKey, body)

    @GetMapping("/{id}")
    @Requires("job.read", resource = "request")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<RequestData>> = records.get(Target(RequestKind, principal, id), RequestData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("job.write", resource = "request")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<RequestData>> =
        records.edit(Target(RequestKind, principal, id), ifMatch, patch, RequestData::class.java)

    @DeleteMapping("/{id}")
    @Requires("job.write", resource = "request")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(RequestKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("job.write", resource = "request")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<RequestData>> =
        records.move(Target(RequestKind, principal, id), ifMatch, body, RequestData::class.java)

    @GetMapping("/{id}/history")
    @Requires("job.read", resource = "request")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(RequestKind, principal, id), limit, cursor)

    @PostMapping("/{id}/items/{itemId}/received")
    @Requires("job.write", resource = "request")
    fun received(
        principal: Principal,
        @PathVariable id: UUID,
        @PathVariable itemId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody(required = false) body: ItemReceivedInput?,
    ): ResponseEntity<RecordEnvelope<RequestData>> {
        val view = items.received(records.mapper.caller(principal), id, itemId, ifMatch, body?.documentId)
        return records.ok(view, RequestData::class.java)
    }

    @PostMapping("/{id}/items/{itemId}/accept")
    @Requires("job.write", resource = "request")
    fun accept(
        principal: Principal,
        @PathVariable id: UUID,
        @PathVariable itemId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<RecordEnvelope<RequestData>> = line(principal, LineCommand(id, itemId, LineMoves.ACCEPT, LineInput(), ifMatch))

    @PostMapping("/{id}/items/{itemId}/reject")
    @Requires("job.write", resource = "request")
    fun reject(
        principal: Principal,
        @PathVariable id: UUID,
        @PathVariable itemId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: RejectInput,
    ): ResponseEntity<RecordEnvelope<RequestData>> =
        line(principal, LineCommand(id, itemId, LineMoves.REJECT, LineInput(note = body.note, code = body.code), ifMatch))

    @PostMapping("/{id}/items/{itemId}/reopen")
    @Requires("job.write", resource = "request")
    fun reopenLine(
        principal: Principal,
        @PathVariable id: UUID,
        @PathVariable itemId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<RecordEnvelope<RequestData>> = line(principal, LineCommand(id, itemId, LineMoves.REOPEN, LineInput(), ifMatch))

    private fun line(
        principal: Principal,
        command: LineCommand,
    ): ResponseEntity<RecordEnvelope<RequestData>> =
        records.ok(lines.firmMove(records.mapper.caller(principal), command), RequestData::class.java)

    @PostMapping("/{id}/remind")
    @Requires("job.write", resource = "request")
    fun remind(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<Void> {
        items.remind(records.mapper.caller(principal), id)
        return ResponseEntity.status(HttpStatus.ACCEPTED).build()
    }
}
