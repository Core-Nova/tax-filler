// GENERATED from contracts/openapi/identity.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.identity

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `RecordKindLifecycle` of contracts/openapi/identity.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class RecordKindLifecycle(
    val type: String,
    val initialStatus: String,
    val statuses: List<LifecycleStatus>,
    val transitions: List<LifecycleTransition>,
)
