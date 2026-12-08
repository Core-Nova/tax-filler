package bg.taxfiller.work.controller

import bg.taxfiller.records.IfMatch
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.work.dto.ChecklistDto
import bg.taxfiller.work.dto.ChecklistInput
import bg.taxfiller.work.mapper.RecordDtoMapper
import bg.taxfiller.work.service.ChecklistService
import jakarta.validation.Valid
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** The checklist of a job (`/v1/checklists/{jobId}`): decided on the job, versioned on its own (`ETag`, `If-Match`). */
@RestController
@RequestMapping("/checklists")
class ChecklistController(
    private val checklists: ChecklistService,
    private val mapper: RecordDtoMapper,
) {
    @GetMapping("/{jobId}")
    @Requires("job.read", resource = "job", idParam = "jobId")
    fun get(
        principal: Principal,
        @PathVariable jobId: UUID,
    ): ResponseEntity<ChecklistDto> = ok(mapper.checklist(checklists.get(mapper.caller(principal), jobId)))

    @PutMapping("/{jobId}")
    @Requires("job.write", resource = "job", idParam = "jobId")
    fun save(
        principal: Principal,
        @PathVariable jobId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: ChecklistInput,
    ): ResponseEntity<ChecklistDto> = ok(mapper.checklist(checklists.save(mapper.caller(principal), jobId, ifMatch, mapper.steps(body))))

    private fun ok(checklist: ChecklistDto): ResponseEntity<ChecklistDto> =
        ResponseEntity.ok().eTag(IfMatch.etag(checklist.version)).body(checklist)
}
