package bg.taxfiller.work.controller

import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.work.dto.ApprovalAnswer
import bg.taxfiller.work.dto.ApprovalData
import bg.taxfiller.work.dto.ApprovalListParams
import bg.taxfiller.work.dto.TransitionRequest
import bg.taxfiller.work.mapper.PageParams
import bg.taxfiller.work.model.ApprovalKind
import bg.taxfiller.work.model.RecordFilters
import bg.taxfiller.work.service.AnswerCommand
import bg.taxfiller.work.service.ApprovalAnswerService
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
 * Client approvals (`/v1/approvals`): the firm's record pattern with `job.read` / `job.write`, and the client's answer
 * (`/answer`, `portal.approve`: a portal contact of the approval's client group, through the BFF).
 */
@RestController
@RequestMapping("/approvals")
class ApprovalController(
    private val records: RecordEndpoints,
    private val answers: ApprovalAnswerService,
) {
    @GetMapping
    @Requires("job.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: ApprovalListParams,
    ): RecordPage<ApprovalData> {
        val filters = RecordFilters(client = params.client, entity = params.entity, job = params.job)
        val query = records.mapper.query(params.status, filters, PageParams(params.q, params.sort, params.limit, params.cursor))
        return records.list(ApprovalKind, principal, query, ApprovalData::class.java)
    }

    @PostMapping
    @Requires("job.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: ApprovalData,
    ): ResponseEntity<RecordEnvelope<ApprovalData>> = records.create(ApprovalKind, principal, idempotencyKey, body)

    @GetMapping("/{id}")
    @Requires("job.read", resource = "approval")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<ApprovalData>> = records.get(Target(ApprovalKind, principal, id), ApprovalData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("job.write", resource = "approval")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<ApprovalData>> =
        records.edit(Target(ApprovalKind, principal, id), ifMatch, patch, ApprovalData::class.java)

    @DeleteMapping("/{id}")
    @Requires("job.write", resource = "approval")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(ApprovalKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("job.write", resource = "approval")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<ApprovalData>> =
        records.move(Target(ApprovalKind, principal, id), ifMatch, body, ApprovalData::class.java)

    @GetMapping("/{id}/history")
    @Requires("job.read", resource = "approval")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(ApprovalKind, principal, id), limit, cursor)

    @PostMapping("/{id}/answer")
    @Requires("portal.approve", resource = "approval")
    fun answer(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: ApprovalAnswer,
    ): ResponseEntity<RecordEnvelope<ApprovalData>> {
        val command = AnswerCommand(body.answer!!, body.question, ifMatch)
        return records.ok(answers.answer(records.mapper.caller(principal), id, command), ApprovalData::class.java)
    }
}
