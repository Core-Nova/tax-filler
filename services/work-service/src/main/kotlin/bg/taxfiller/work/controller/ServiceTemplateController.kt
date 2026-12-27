package bg.taxfiller.work.controller

import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.work.dto.DueRuleFallback
import bg.taxfiller.work.dto.JobDocumentRequest
import bg.taxfiller.work.dto.JobTemplateSeedRequest
import bg.taxfiller.work.dto.JobTemplateSeedResult
import bg.taxfiller.work.dto.RequestData
import bg.taxfiller.work.dto.SeededJobTemplate
import bg.taxfiller.work.dto.StartJobRequest
import bg.taxfiller.work.dto.StartedJobResult
import bg.taxfiller.work.model.JobStart
import bg.taxfiller.work.model.JobTemplateKind
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.service.JobRequestSender
import bg.taxfiller.work.service.JobStarter
import bg.taxfiller.work.service.JobTemplateSeeder
import jakarta.servlet.http.HttpServletRequest
import jakarta.validation.Valid
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * Job templates from the ready-made services (TX04, behind `firm.service_catalogue`): adding them (`firm.manage`), starting
 * the work of a `once` or `event` template for a client, and sending a job's document list (both `job.write`).
 */
@RestController
class ServiceTemplateController(
    private val records: RecordEndpoints,
    private val seeder: JobTemplateSeeder,
    private val starter: JobStarter,
    private val requests: JobRequestSender,
) {
    /** The caller's token goes on to tax-engine, to learn which deadline rules the packs hold. */
    @PostMapping("/job-templates/seed")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun seed(
        principal: Principal,
        @Valid @RequestBody body: JobTemplateSeedRequest,
        request: HttpServletRequest,
    ): ResponseEntity<JobTemplateSeedResult> {
        val language = body.language ?: JobTemplateSeeder.BULGARIAN
        val made = seeder.seed(records.mapper.caller(principal), body.keys.orEmpty(), language, tokenOf(request))
        val created =
            made.created.map { template ->
                val name = template.data.path(JobTemplateKind.NAME).asText()
                SeededJobTemplate(template.id, template.data.path(JobTemplateKind.SERVICE_KEY).asText(), name)
            }
        val fallbacks = made.fallbacks.map { DueRuleFallback(it.serviceKey, it.dueRule, it.dueDays) }
        return ResponseEntity.status(HttpStatus.CREATED).body(JobTemplateSeedResult(created, made.skipped, fallbacks))
    }

    @PostMapping("/job-templates/{id}/start")
    @Requires("job.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun start(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: StartJobRequest,
        request: HttpServletRequest,
    ): ResponseEntity<StartedJobResult> {
        val key = idempotencyKey ?: throw ValidationFailedException(IDEMPOTENCY_KEY, "required")
        val uuid = runCatching { UUID.fromString(key) }.getOrNull() ?: throw ValidationFailedException(IDEMPOTENCY_KEY, "invalid")
        val start = JobStart(id, body.clientId!!, body.entityId!!, body.engagementId, body.date!!, body.sendRequest == true)
        val made = starter.start(records.mapper.caller(principal), uuid, start, tokenOf(request))
        return ResponseEntity
            .status(HttpStatus.CREATED)
            .body(StartedJobResult(made.jobId, made.due, made.dueSource, made.requestId))
    }

    @PostMapping("/jobs/{id}/document-request")
    @Requires("job.write", resource = "job")
    fun sendRequest(
        principal: Principal,
        @PathVariable id: UUID,
        @Valid @RequestBody(required = false) body: JobDocumentRequest?,
    ): ResponseEntity<RecordEnvelope<RequestData>> {
        val view = requests.send(records.mapper.caller(principal), id, body?.due)
        return ResponseEntity
            .status(HttpStatus.CREATED)
            .eTag(IfMatch.etag(view.record.version))
            .body(records.mapper.envelope(view, RequestData::class.java))
    }

    private fun tokenOf(request: HttpServletRequest): String? = request.getHeader(HttpHeaders.AUTHORIZATION)?.removePrefix(BEARER)

    private companion object {
        const val BEARER = "Bearer "
        const val IDEMPOTENCY_KEY = "Idempotency-Key"
    }
}
