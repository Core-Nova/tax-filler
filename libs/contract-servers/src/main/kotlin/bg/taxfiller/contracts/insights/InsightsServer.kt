// GENERATED from contracts/openapi/insights.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.insights

import org.springframework.format.annotation.DateTimeFormat
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestParam
import java.time.LocalDate
import java.util.UUID

// Not generated (implement these by hand):
//   GET /v1/reports/{name}/export (exportReport): answer text/csv
//   GET /actuator/health/liveness (healthLive): outside /v1 (framework or @Unversioned)
//   GET /version (version): outside /v1 (framework or @Unversioned)

/** `GET /v1/planner` of insights-service (`getPlanner`). */
interface GetPlannerEndpoint {
    @GetMapping("/planner")
    fun getPlanner(
        @RequestParam("week", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) week: LocalDate?,
        @RequestParam("member", required = false) member: UUID?,
    ): Planner
}

/** `GET /v1/reports/{name}` of insights-service (`getReport`). */
interface GetReportEndpoint {
    @GetMapping("/reports/{name}")
    fun getReport(
        @PathVariable("name") name: String,
        @RequestParam("from", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam("to", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("member", required = false) member: UUID?,
    ): Report
}

/** `GET /v1/today/{memberId}` of insights-service (`getToday`). */
interface GetTodayEndpoint {
    @GetMapping("/today/{memberId}")
    fun getToday(
        @PathVariable("memberId") memberId: UUID,
    ): Today
}

/** `GET /v1/search` of insights-service (`search`). */
interface SearchEndpoint {
    @GetMapping("/search")
    fun search(
        @RequestParam("q") q: String,
        @RequestParam("type", required = false) type: List<String>?,
        @RequestParam("limit", required = false) limit: Int?,
    ): SearchResults
}
