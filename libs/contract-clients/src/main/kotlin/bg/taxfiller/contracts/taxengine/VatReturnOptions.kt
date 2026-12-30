// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `VatReturnOptions` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatReturnOptions(
    val carriedCredit: String? = null,
    val openCredits: List<VatOpenCredit>? = null,
    val enteredCells: Map<String, String>? = null,
    val alreadyFiled: Boolean? = null,
)
