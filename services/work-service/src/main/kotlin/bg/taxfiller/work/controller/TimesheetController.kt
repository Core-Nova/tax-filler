package bg.taxfiller.work.controller

import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.work.dto.CapacityParams
import bg.taxfiller.work.dto.CapacityReport
import bg.taxfiller.work.dto.CommentInput
import bg.taxfiller.work.dto.TimesheetData
import bg.taxfiller.work.dto.TimesheetListParams
import bg.taxfiller.work.mapper.PageParams
import bg.taxfiller.work.model.CapacityQuery
import bg.taxfiller.work.model.RecordFilters
import bg.taxfiller.work.model.RecordQuery
import bg.taxfiller.work.model.TimesheetKind
import bg.taxfiller.work.service.CapacityService
import bg.taxfiller.work.service.TimesheetService
import bg.taxfiller.work.service.WeekTarget
import jakarta.validation.Valid
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * Weekly timesheets (`/v1/timesheets/{memberId}/{week}`): a member's own week with `time.submit`; another member's
 * week also needs `time.approve` (decided in the service: 404 without it). Approvers list, approve and send back
 * with `time.approve`.
 */
@RestController
@RequestMapping("/timesheets")
class TimesheetController(
    private val records: RecordEndpoints,
    private val timesheets: TimesheetService,
) {
    @GetMapping
    @Requires("time.approve", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: TimesheetListParams,
    ): RecordPage<TimesheetData> {
        val filters = RecordFilters(assignee = params.member?.toString(), week = params.week)
        val query = records.mapper.query(params.status, filters, PageParams(limit = params.limit, cursor = params.cursor))
        return records.mapper.page(timesheets.list(records.mapper.caller(principal), query), TimesheetData::class.java)
    }

    @GetMapping("/{memberId}/{week}")
    @Requires("time.submit", resource = ResourceTypes.ACTIVE_FIRM)
    fun get(
        principal: Principal,
        @PathVariable memberId: UUID,
        @PathVariable week: String,
    ): ResponseEntity<RecordEnvelope<TimesheetData>> =
        records.ok(timesheets.get(target(principal, memberId, week)), TimesheetData::class.java)

    @PostMapping("/{memberId}/{week}/submit")
    @Requires("time.submit", resource = ResourceTypes.ACTIVE_FIRM)
    fun submit(
        principal: Principal,
        @PathVariable memberId: UUID,
        @PathVariable week: String,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<RecordEnvelope<TimesheetData>> = move(target(principal, memberId, week), TimesheetKind.SUBMITTED, null, ifMatch)

    @PostMapping("/{memberId}/{week}/approve")
    @Requires("time.approve", resource = ResourceTypes.ACTIVE_FIRM)
    fun approve(
        principal: Principal,
        @PathVariable memberId: UUID,
        @PathVariable week: String,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<RecordEnvelope<TimesheetData>> = move(target(principal, memberId, week), TimesheetKind.APPROVED, null, ifMatch)

    @PostMapping("/{memberId}/{week}/sendback")
    @Requires("time.approve", resource = ResourceTypes.ACTIVE_FIRM)
    fun sendBack(
        principal: Principal,
        @PathVariable memberId: UUID,
        @PathVariable week: String,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: CommentInput,
    ): ResponseEntity<RecordEnvelope<TimesheetData>> = move(target(principal, memberId, week), TimesheetKind.OPEN, body.comment, ifMatch)

    @GetMapping("/{memberId}/{week}/history")
    @Requires("time.submit", resource = ResourceTypes.ACTIVE_FIRM)
    fun history(
        principal: Principal,
        @PathVariable memberId: UUID,
        @PathVariable week: String,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage =
        timesheets.history(target(principal, memberId, week), RecordQuery(limit = limit ?: RecordQuery.DEFAULT_LIMIT, cursor = cursor))

    private fun move(
        target: WeekTarget,
        to: String,
        comment: String?,
        ifMatch: String?,
    ): ResponseEntity<RecordEnvelope<TimesheetData>> {
        val input = comment?.let { mapOf(TimesheetKind.COMMENT to it) }.orEmpty()
        return records.ok(timesheets.move(target, to, input, ifMatch), TimesheetData::class.java)
    }

    private fun target(
        principal: Principal,
        memberId: UUID,
        week: String,
    ) = WeekTarget(records.mapper.caller(principal), memberId, week)
}

/** Planned hours against capacity (`/v1/capacity`, `report.read`): a read model per member and ISO week. */
@RestController
@RequestMapping("/capacity")
class CapacityController(
    private val records: RecordEndpoints,
    private val capacity: CapacityService,
) {
    @GetMapping
    @Requires("report.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun get(
        principal: Principal,
        params: CapacityParams,
    ): CapacityReport =
        records.mapper.capacity(capacity.report(records.mapper.caller(principal), CapacityQuery(params.from, params.to, params.member)))
}
