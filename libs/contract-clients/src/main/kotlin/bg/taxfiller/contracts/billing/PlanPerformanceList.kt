// GENERATED from contracts/openapi/billing.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.billing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PlanPerformanceList` of contracts/openapi/billing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PlanPerformanceList(
    val items: List<PlanPerformance>,
)
