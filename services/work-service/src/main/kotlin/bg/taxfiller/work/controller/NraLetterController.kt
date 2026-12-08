package bg.taxfiller.work.controller

import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.work.dto.NraLetterData
import bg.taxfiller.work.dto.NraLetterListParams
import bg.taxfiller.work.dto.TransitionRequest
import bg.taxfiller.work.mapper.PageParams
import bg.taxfiller.work.model.NraLetterKind
import bg.taxfiller.work.model.RecordFilters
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

/**
 * The NRA letters register (`/v1/nra-letters`): list, create, read, edit, moves and history; letters are not deleted.
 * Every move is posted with `job.write`; the partner's `approve` and `sendback` need `job.review`, decided in the service.
 */
@RestController
@RequestMapping("/nra-letters")
class NraLetterController(
    private val records: RecordEndpoints,
) {
    @GetMapping
    @Requires("job.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: NraLetterListParams,
    ): RecordPage<NraLetterData> {
        val filters = RecordFilters(client = params.client, entity = params.entity, assignee = params.assignee?.toString())
        val query = records.mapper.query(params.status, filters, PageParams(params.q, params.sort, params.limit, params.cursor))
        return records.list(NraLetterKind, principal, query, NraLetterData::class.java)
    }

    @PostMapping
    @Requires("job.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: NraLetterData,
    ): ResponseEntity<RecordEnvelope<NraLetterData>> = records.create(NraLetterKind, principal, idempotencyKey, body)

    @GetMapping("/{id}")
    @Requires("job.read", resource = "nra_letter")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<NraLetterData>> = records.get(Target(NraLetterKind, principal, id), NraLetterData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("job.write", resource = "nra_letter")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<NraLetterData>> =
        records.edit(Target(NraLetterKind, principal, id), ifMatch, patch, NraLetterData::class.java)

    @PostMapping("/{id}/transitions")
    @Requires("job.write", resource = "nra_letter")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<NraLetterData>> =
        records.move(Target(NraLetterKind, principal, id), ifMatch, body, NraLetterData::class.java)

    @GetMapping("/{id}/history")
    @Requires("job.read", resource = "nra_letter")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(NraLetterKind, principal, id), limit, cursor)
}
