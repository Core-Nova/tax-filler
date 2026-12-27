// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `FixedAssetPlans` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FixedAssetPlans(
    val accounting: List<PlanYear>,
    val tax: List<PlanYear>,
    val monthly: String,
    val booked: String,
    val carrying: String,
    val notChecked: List<EngineNote>,
)
