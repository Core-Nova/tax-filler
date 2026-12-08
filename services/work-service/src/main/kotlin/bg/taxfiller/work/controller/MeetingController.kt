package bg.taxfiller.work.controller

import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.work.dto.MeetingData
import bg.taxfiller.work.dto.MeetingListParams
import bg.taxfiller.work.dto.TransitionRequest
import bg.taxfiller.work.mapper.PageParams
import bg.taxfiller.work.model.MeetingKind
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

/** Meetings (`/v1/meetings`): read with `job.read`, booked, moved and cancelled with `meeting.write`. */
@RestController
@RequestMapping("/meetings")
class MeetingController(
    private val records: RecordEndpoints,
) {
    @GetMapping
    @Requires("job.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: MeetingListParams,
    ): RecordPage<MeetingData> {
        val filters =
            RecordFilters(
                client = params.client,
                assignee = params.assignee?.toString(),
                from = params.from?.toString(),
                to = params.to?.toString(),
            )
        val query = records.mapper.query(params.status, filters, PageParams(params.q, params.sort, params.limit, params.cursor))
        return records.list(MeetingKind, principal, query, MeetingData::class.java)
    }

    @PostMapping
    @Requires("meeting.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: MeetingData,
    ): ResponseEntity<RecordEnvelope<MeetingData>> = records.create(MeetingKind, principal, idempotencyKey, body)

    @GetMapping("/{id}")
    @Requires("job.read", resource = "meeting")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<MeetingData>> = records.get(Target(MeetingKind, principal, id), MeetingData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("meeting.write", resource = "meeting")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<MeetingData>> =
        records.edit(Target(MeetingKind, principal, id), ifMatch, patch, MeetingData::class.java)

    @DeleteMapping("/{id}")
    @Requires("meeting.write", resource = "meeting")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(MeetingKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("meeting.write", resource = "meeting")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<MeetingData>> =
        records.move(Target(MeetingKind, principal, id), ifMatch, body, MeetingData::class.java)

    @GetMapping("/{id}/history")
    @Requires("job.read", resource = "meeting")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(MeetingKind, principal, id), limit, cursor)
}
