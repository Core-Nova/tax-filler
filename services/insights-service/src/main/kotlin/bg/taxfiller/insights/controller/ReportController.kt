package bg.taxfiller.insights.controller

import bg.taxfiller.insights.dto.PlannerDto
import bg.taxfiller.insights.dto.ReportDto
import bg.taxfiller.insights.dto.ReportFilters
import bg.taxfiller.insights.dto.SearchResultsDto
import bg.taxfiller.insights.mapper.ReportDtoMapper
import bg.taxfiller.insights.service.PlannerService
import bg.taxfiller.insights.service.ReportParams
import bg.taxfiller.insights.service.ReportService
import bg.taxfiller.insights.service.SearchService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/** One management report (`/v1/reports/{name}`); the period and filters are checked in the service (400). */
@RestController
class ReportController(
    private val reports: ReportService,
    private val mapper: ReportDtoMapper,
) {
    @GetMapping("/reports/{name}")
    @Requires("report.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun get(
        principal: Principal,
        @PathVariable name: String,
        params: ReportFilters,
    ): ReportDto = mapper.toDto(reports.report(principal, name, ReportParams(params.from, params.to, params.client, params.member)))
}

/** The week planner (`/v1/planner`): items per day and each member's capacity. */
@RestController
class PlannerController(
    private val planner: PlannerService,
    private val mapper: ReportDtoMapper,
) {
    @GetMapping("/planner")
    @Requires("report.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun get(
        principal: Principal,
        @RequestParam(required = false) week: String?,
        @RequestParam(required = false) member: String?,
    ): PlannerDto = mapper.toDto(planner.week(principal, week, member))
}

/** The global search (`/v1/search`, Ctrl+K) over the search index, filtered by access. */
@RestController
class SearchController(
    private val search: SearchService,
    private val mapper: ReportDtoMapper,
) {
    @GetMapping("/search")
    @Requires("client.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun get(
        principal: Principal,
        @RequestParam(required = false) q: String?,
        @RequestParam(required = false) type: List<String>?,
        @RequestParam(required = false) limit: Int?,
    ): SearchResultsDto = mapper.toDto(search.search(principal, q, type, limit))
}
