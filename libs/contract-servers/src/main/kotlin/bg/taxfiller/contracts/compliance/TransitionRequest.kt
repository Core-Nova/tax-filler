// GENERATED from contracts/openapi/compliance.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.compliance

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `TransitionRequest` of contracts/openapi/compliance.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class TransitionRequest(
    val to: String,
    val input: Map<String, Any?>? = null,
)
