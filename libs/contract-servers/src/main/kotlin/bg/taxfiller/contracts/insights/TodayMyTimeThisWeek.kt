// GENERATED from contracts/openapi/insights.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.insights

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `TodayMyTimeThisWeek` of contracts/openapi/insights.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class TodayMyTimeThisWeek(
    val weekStart: LocalDate,
    val hours: String,
    val targetHours: String,
    val submitted: Boolean,
)
