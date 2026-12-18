package bg.taxfiller.insights.controller

import bg.taxfiller.insights.dto.PlannerDto
import bg.taxfiller.insights.dto.ReportDto
import bg.taxfiller.insights.dto.ReportFilters
import bg.taxfiller.insights.dto.SearchResultsDto
import bg.taxfiller.insights.mapper.ReportCsvWriter
import bg.taxfiller.insights.mapper.ReportDtoMapper
import bg.taxfiller.insights.service.PlannerService
import bg.taxfiller.insights.service.ReportParams
import bg.taxfiller.insights.service.ReportService
import bg.taxfiller.insights.service.SearchService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody
import java.io.OutputStreamWriter
import java.nio.charset.StandardCharsets

/** One management report (`/v1/reports/{name}`); the period and filters are checked in the service (400). */
@RestController
class ReportController(
    private val reports: ReportService,
    private val mapper: ReportDtoMapper,
    private val csv: ReportCsvWriter,
) {
    @GetMapping("/reports/{name}")
    @Requires("report.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun get(
        principal: Principal,
        @PathVariable name: String,
        params: ReportFilters,
    ): ReportDto = mapper.toDto(reports.report(principal, name, ReportParams(params.from, params.to, params.client, params.member)))

    /**
     * AF36: the report as CSV (UTF-8 with a byte order mark, formula-safe), behind the flag `firm.reports`. The report is built
     * and checked first (access, period, filters: the same errors as the JSON route), then written to the response as it
     * is produced. Same permission as the report: it hands out nothing the JSON route does not.
     */
    @GetMapping("/reports/{name}/export")
    @Requires("report.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun export(
        principal: Principal,
        @PathVariable name: String,
        params: ReportFilters,
        @RequestParam(required = false) delimiter: String?,
        @RequestParam(required = false) decimal: String?,
    ): ResponseEntity<StreamingResponseBody> {
        val (report, format) =
            reports.export(principal, name, ReportParams(params.from, params.to, params.client, params.member), delimiter, decimal)
        val dto = mapper.toDto(report)
        val body = StreamingResponseBody { out -> csv.write(OutputStreamWriter(out, StandardCharsets.UTF_8), dto, format) }
        return ResponseEntity
            .ok()
            .contentType(MediaType.parseMediaType("text/csv;charset=UTF-8"))
            .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"${fileName(dto)}\"")
            .header(HttpHeaders.CACHE_CONTROL, "no-store")
            .body(body)
    }

    /** `report-<name>[-<from>_<to>].csv`: the name is a known report key and the days are dates, so nothing needs escaping. */
    private fun fileName(report: ReportDto): String =
        listOfNotNull("report", report.name, report.from?.let { "${it}_${report.to}" }).joinToString("-") + ".csv"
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
