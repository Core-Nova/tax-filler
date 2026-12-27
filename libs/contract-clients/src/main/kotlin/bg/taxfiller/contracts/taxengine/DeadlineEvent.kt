// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `DeadlineEvent` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class DeadlineEvent(
    val ruleKey: String,
    val title: Map<String, String>,
    val event: Map<String, String>,
    val serviceKeys: List<String>,
    val term: EventTermRule,
    val moves: Boolean,
    val legalRef: String,
    val penalty: String?,
    val verify: Boolean,
)
