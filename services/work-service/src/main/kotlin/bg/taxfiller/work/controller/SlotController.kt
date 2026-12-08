package bg.taxfiller.work.controller

import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.work.dto.SlotData
import bg.taxfiller.work.dto.SlotListParams
import bg.taxfiller.work.mapper.PageParams
import bg.taxfiller.work.model.RecordFilters
import bg.taxfiller.work.model.SlotKind
import jakarta.validation.Valid
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Booking slots (`/v1/slots`): made and deleted with `meeting.write`; a meeting books them. */
@RestController
@RequestMapping("/slots")
class SlotController(
    private val records: RecordEndpoints,
) {
    @GetMapping
    @Requires("job.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: SlotListParams,
    ): RecordPage<SlotData> {
        val filters = RecordFilters(assignee = params.assignee?.toString(), from = params.from?.toString(), to = params.to?.toString())
        val query = records.mapper.query(null, filters, PageParams(params.q, params.sort, params.limit, params.cursor))
        return records.list(SlotKind, principal, query, SlotData::class.java)
    }

    @PostMapping
    @Requires("meeting.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: SlotData,
    ): ResponseEntity<RecordEnvelope<SlotData>> = records.create(SlotKind, principal, idempotencyKey, body)

    @GetMapping("/{id}")
    @Requires("job.read", resource = "slot")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<SlotData>> = records.get(Target(SlotKind, principal, id), SlotData::class.java)

    @DeleteMapping("/{id}")
    @Requires("meeting.write", resource = "slot")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(SlotKind, principal, id), ifMatch)
}
