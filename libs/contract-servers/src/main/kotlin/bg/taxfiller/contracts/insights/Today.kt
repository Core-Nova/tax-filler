// GENERATED from contracts/openapi/insights.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.insights

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `Today` of contracts/openapi/insights.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Today(
    val memberId: UUID,
    val asOf: Instant,
    val myWork: TodayMyWork,
    val waitingForMyReview: TodayWaitingForMyReview,
    val risk: TodayRisk,
    val myTimeThisWeek: TodayMyTimeThisWeek,
    val invoices: TodayInvoices? = null,
    val meetings: List<TodayMeeting>? = null,
)
