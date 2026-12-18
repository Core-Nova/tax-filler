package bg.taxfiller.work.controller

import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.work.dto.JobTemplateData
import bg.taxfiller.work.dto.JobTemplateListParams
import bg.taxfiller.work.dto.RecurringGenerateResult
import bg.taxfiller.work.dto.TransitionRequest
import bg.taxfiller.work.mapper.PageParams
import bg.taxfiller.work.model.JobTemplateKind
import bg.taxfiller.work.model.RecordFilters
import bg.taxfiller.work.service.RecurringJobGenerator
import com.fasterxml.jackson.databind.JsonNode
import jakarta.servlet.http.HttpServletRequest
import jakarta.validation.Valid
import org.springframework.format.annotation.DateTimeFormat
import org.springframework.http.HttpHeaders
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
import java.time.LocalDate
import java.util.UUID

/**
 * Job templates of recurring work (`/v1/job-templates`, AF08, behind `firm.recurring_work`): every member reads them
 * (`job.read`), `firm.manage` writes, moves and generates. The records follow libs/records (history lines, `If-Match`).
 */
@RestController
@RequestMapping("/job-templates")
class JobTemplateController(
    private val records: RecordEndpoints,
    private val generator: RecurringJobGenerator,
) {
    @GetMapping
    @Requires("job.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: JobTemplateListParams,
    ): RecordPage<JobTemplateData> {
        val query = records.mapper.query(params.status, RecordFilters(), PageParams(params.q, params.sort, params.limit, params.cursor))
        return records.list(JobTemplateKind, principal, query, JobTemplateData::class.java)
    }

    @PostMapping
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: JobTemplateData,
    ): ResponseEntity<RecordEnvelope<JobTemplateData>> = records.create(JobTemplateKind, principal, idempotencyKey, body)

    /** The caller's token goes on to tax-engine with the request for the rule packs' compliance calendar. */
    @PostMapping("/generate")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun generate(
        principal: Principal,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) asOf: LocalDate?,
        request: HttpServletRequest,
    ): RecurringGenerateResult {
        val token = request.getHeader(HttpHeaders.AUTHORIZATION)?.removePrefix(BEARER)
        val (day, result) = generator.generate(records.mapper.caller(principal), asOf, token)
        return RecurringGenerateResult(day, result.created, result.existing, result.templates, result.missingRules)
    }

    @GetMapping("/{id}")
    @Requires("job.read", resource = "job_template")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<JobTemplateData>> = records.get(Target(JobTemplateKind, principal, id), JobTemplateData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("firm.manage", resource = "job_template")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<JobTemplateData>> =
        records.edit(Target(JobTemplateKind, principal, id), ifMatch, patch, JobTemplateData::class.java)

    @DeleteMapping("/{id}")
    @Requires("firm.manage", resource = "job_template")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(JobTemplateKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("firm.manage", resource = "job_template")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<JobTemplateData>> =
        records.move(Target(JobTemplateKind, principal, id), ifMatch, body, JobTemplateData::class.java)

    @GetMapping("/{id}/history")
    @Requires("job.read", resource = "job_template")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(JobTemplateKind, principal, id), limit, cursor)

    private companion object {
        const val BEARER = "Bearer "
    }
}
