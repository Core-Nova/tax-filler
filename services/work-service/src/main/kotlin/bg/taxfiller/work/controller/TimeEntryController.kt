package bg.taxfiller.work.controller

import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.work.dto.TimeEntryData
import bg.taxfiller.work.dto.TimeEntryListParams
import bg.taxfiller.work.mapper.PageParams
import bg.taxfiller.work.model.IsoWeeks
import bg.taxfiller.work.model.RecordFilters
import bg.taxfiller.work.model.TimeEntryKind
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
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Time entries (`/v1/time-entries`): read with `job.read`, logged, changed and removed with `time.submit`. */
@RestController
@RequestMapping("/time-entries")
class TimeEntryController(
    private val records: RecordEndpoints,
) {
    @GetMapping
    @Requires("job.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: TimeEntryListParams,
    ): RecordPage<TimeEntryData> {
        val filters =
            RecordFilters(assignee = params.member?.toString(), job = params.job, week = IsoWeeks.checked(params.week, WEEK))
        val query = records.mapper.query(params.status, filters, PageParams(params.q, params.sort, params.limit, params.cursor))
        return records.list(TimeEntryKind, principal, query, TimeEntryData::class.java)
    }

    @PostMapping
    @Requires("time.submit", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: TimeEntryData,
    ): ResponseEntity<RecordEnvelope<TimeEntryData>> = records.create(TimeEntryKind, principal, idempotencyKey, body)

    @GetMapping("/{id}")
    @Requires("job.read", resource = "time_entry")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<TimeEntryData>> = records.get(Target(TimeEntryKind, principal, id), TimeEntryData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("time.submit", resource = "time_entry")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<TimeEntryData>> =
        records.edit(Target(TimeEntryKind, principal, id), ifMatch, patch, TimeEntryData::class.java)

    @DeleteMapping("/{id}")
    @Requires("time.submit", resource = "time_entry")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(TimeEntryKind, principal, id), ifMatch)

    private companion object {
        const val WEEK = "week"
    }
}
