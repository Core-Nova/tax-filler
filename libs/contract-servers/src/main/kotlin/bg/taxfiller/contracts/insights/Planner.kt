// GENERATED from contracts/openapi/insights.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.insights

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `Planner` of contracts/openapi/insights.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Planner(
    val weekStart: LocalDate,
    val weekEnd: LocalDate,
    val items: List<PlannerItem>,
    val capacity: List<PlannerCapacity>,
)
