package bg.taxfiller.work.controller

import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.work.dto.BulkRequest
import bg.taxfiller.work.dto.BulkResult
import bg.taxfiller.work.dto.JobData
import bg.taxfiller.work.dto.JobListParams
import bg.taxfiller.work.dto.TransitionRequest
import bg.taxfiller.work.mapper.PageParams
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RecordFilters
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
 * Jobs (`/v1/jobs`): list, create, read, edit, delete, history, bulk and the pipeline moves. Every move is posted
 * with `job.write`; the move's own permission (`job.review` to approve or send back, `job.file` to file or reopen) is
 * decided in the service.
 */
@RestController
@RequestMapping("/jobs")
class JobController(
    private val records: RecordEndpoints,
) {
    @GetMapping
    @Requires("job.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: JobListParams,
    ): RecordPage<JobData> {
        val filters =
            RecordFilters(
                client = params.client,
                entity = params.entity,
                assignee = params.assignee?.toString(),
                period = params.period,
                due = params.due?.toString(),
                coveredFor = params.coveredFor?.toString(),
            )
        val query = records.mapper.query(params.status, filters, PageParams(params.q, params.sort, params.limit, params.cursor))
        return records.list(JobKind, principal, query, JobData::class.java)
    }

    @PostMapping
    @Requires("job.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: JobData,
    ): ResponseEntity<RecordEnvelope<JobData>> = records.create(JobKind, principal, idempotencyKey, body)

    @GetMapping("/{id}")
    @Requires("job.read", resource = "job")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<JobData>> = records.get(Target(JobKind, principal, id), JobData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("job.write", resource = "job")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<JobData>> = records.edit(Target(JobKind, principal, id), ifMatch, patch, JobData::class.java)

    @DeleteMapping("/{id}")
    @Requires("job.write", resource = "job")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(JobKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("job.write", resource = "job")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<JobData>> = records.move(Target(JobKind, principal, id), ifMatch, body, JobData::class.java)

    @GetMapping("/{id}/history")
    @Requires("job.read", resource = "job")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(JobKind, principal, id), limit, cursor)

    @PostMapping("/bulk")
    @Requires("job.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun bulk(
        principal: Principal,
        @Valid @RequestBody body: BulkRequest,
    ): BulkResult = records.bulk(JobKind, principal, body)
}
