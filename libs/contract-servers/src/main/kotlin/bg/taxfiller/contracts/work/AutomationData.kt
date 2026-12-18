// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `AutomationData` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AutomationData(
    val name: String,
    val trigger: AutomationDataTrigger,
    val conditions: List<AutomationDataConditionsItem>? = null,
    val action: AutomationDataAction,
    val repeatEveryDays: Int? = null,
)
