// GENERATED from contracts/openapi/compliance.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.compliance

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `Action` of contracts/openapi/compliance.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Action(
    val key: String,
    val label: String? = null,
    val kind: String,
    val to: String? = null,
    val input: List<String>? = null,
)
