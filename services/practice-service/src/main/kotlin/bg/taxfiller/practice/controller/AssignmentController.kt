package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.AssignmentData
import bg.taxfiller.practice.dto.AssignmentListParams
import bg.taxfiller.practice.dto.TransitionRequest
import bg.taxfiller.practice.mapper.PageParams
import bg.taxfiller.practice.model.AssignmentKind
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

/** Who works on a client group and whether it is restricted (`/v1/assignments`), one per client group. */
@RestController
@RequestMapping("/assignments")
class AssignmentController(
    private val records: RecordEndpoints,
) {
    @GetMapping
    @Requires("client.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: AssignmentListParams,
    ): RecordPage<AssignmentData> {
        val page = PageParams(null, params.sort, params.limit, params.cursor)
        val query = records.mapper.query(client = params.client, assignee = params.assignee, page = page)
        return records.list(AssignmentKind, principal, query, AssignmentData::class.java)
    }

    @PostMapping
    @Requires("client.assign", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: AssignmentData,
    ): ResponseEntity<RecordEnvelope<AssignmentData>> = records.create(AssignmentKind, principal, idempotencyKey, body)

    @GetMapping("/{id}")
    @Requires("client.read", resource = "assignment")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<AssignmentData>> = records.get(Target(AssignmentKind, principal, id), AssignmentData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("client.assign", resource = "assignment")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<AssignmentData>> =
        records.edit(Target(AssignmentKind, principal, id), ifMatch, patch, AssignmentData::class.java)

    @DeleteMapping("/{id}")
    @Requires("client.assign", resource = "assignment")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(AssignmentKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("client.assign", resource = "assignment")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<AssignmentData>> =
        records.move(Target(AssignmentKind, principal, id), ifMatch, body, AssignmentData::class.java)

    @GetMapping("/{id}/history")
    @Requires("client.read", resource = "assignment")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(AssignmentKind, principal, id), limit, cursor)
}
