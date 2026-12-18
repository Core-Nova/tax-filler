// GENERATED from contracts/openapi/filing.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `ChildrenDeclarationChildrenItemDisabilityDecision` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ChildrenDeclarationChildrenItemDisabilityDecision(
    val number: String? = null,
    val date: String? = null,
    val validUntil: String? = null,
)
