// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `RecordKindLifecycle` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class RecordKindLifecycle(
    val type: String,
    val initialStatus: String,
    val statuses: List<LifecycleStatus>,
    val transitions: List<LifecycleTransition>,
)
