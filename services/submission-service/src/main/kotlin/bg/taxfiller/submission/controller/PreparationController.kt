package bg.taxfiller.submission.controller

import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.DecidedInService
import bg.taxfiller.submission.dto.PreparationListResponse
import bg.taxfiller.submission.dto.PreparationResponse
import bg.taxfiller.submission.dto.PrepareRequest
import bg.taxfiller.submission.mapper.PreparationMapper
import bg.taxfiller.submission.model.PrepareCommand
import bg.taxfiller.submission.service.PreparationFormService
import bg.taxfiller.submission.service.PreparationService
import bg.taxfiller.web.ProblemException
import jakarta.servlet.http.HttpServletRequest
import jakarta.validation.Valid
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.net.URI
import java.util.UUID

/** `/preparations`: prepare a return, list and read preparations, download the PDF. */
@RestController
@RequestMapping("/preparations")
class PreparationController(
    private val service: PreparationService,
    private val forms: PreparationFormService,
    private val mapper: PreparationMapper,
) {
    @PostMapping
    @DecidedInService("filing.prepare", reason = FROM_FILING)
    fun prepare(
        @Valid @RequestBody body: PrepareRequest,
        @RequestHeader(name = "Idempotency-Key", required = false) idempotencyKey: String?,
        principal: Principal,
        request: HttpServletRequest,
    ): ResponseEntity<PreparationResponse> {
        if (idempotencyKey != null && idempotencyKey.length !in KEY_LENGTH) {
            throw ProblemException(HttpStatus.BAD_REQUEST, "validation_failed", "Idempotency-Key must be 8 to 100 characters")
        }
        val outcome = service.prepare(principal, request.bearer(), PrepareCommand(body.caseId, body.caseVersion!!, idempotencyKey))
        val response = mapper.toResponse(outcome.preparation)
        if (!outcome.created) return ResponseEntity.ok(response)
        return ResponseEntity.created(URI.create("/v1/preparations/${response.id}")).body(response)
    }

    @GetMapping
    @DecidedInService("filing.prepare", reason = FROM_FILING)
    fun list(
        @RequestParam caseId: UUID,
        principal: Principal,
        request: HttpServletRequest,
    ): PreparationListResponse = mapper.toResponse(service.list(principal, request.bearer(), caseId))

    @GetMapping("/{id}")
    @DecidedInService("filing.prepare", reason = STORED_OWNER)
    fun get(
        @PathVariable id: UUID,
        principal: Principal,
    ): PreparationResponse = mapper.toResponse(service.get(principal, id))

    @GetMapping("/{id}/form.pdf", produces = [MediaType.APPLICATION_PDF_VALUE, MediaType.APPLICATION_PROBLEM_JSON_VALUE])
    @DecidedInService("filing.prepare", reason = STORED_OWNER)
    fun form(
        @PathVariable id: UUID,
        principal: Principal,
        request: HttpServletRequest,
    ): ResponseEntity<ByteArray> {
        val form = forms.form(principal, request.bearer(), id)
        return ResponseEntity
            .ok()
            .contentType(MediaType.APPLICATION_PDF)
            .header(HttpHeaders.CACHE_CONTROL, "private, no-store")
            .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"${form.filename}\"")
            .header("X-Content-Type-Options", "nosniff")
            .body(form.bytes)
    }

    private fun HttpServletRequest.bearer(): String = getHeader(HttpHeaders.AUTHORIZATION).substring(BEARER_PREFIX).trim()

    private companion object {
        val KEY_LENGTH = 8..100
        const val BEARER_PREFIX = 7
        const val FROM_FILING = "the case comes from filing-service with the caller's token; decided on the owner it reports"
        const val STORED_OWNER = "decided on the taxpayer and tax year stored with the preparation"
    }
}
