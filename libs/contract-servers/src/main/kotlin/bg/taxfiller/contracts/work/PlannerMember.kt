// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PlannerMember` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PlannerMember(
    val memberId: String,
    val capacityHours: String,
    val plannedHours: String,
    val absenceHours: String,
    val items: List<PlannerItem>,
)
