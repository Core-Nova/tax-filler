// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporateAdjustmentOption` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateAdjustmentOption(
    val code: String,
    val name: Map<String, String>,
    val kind: String,
    val enter: List<String>,
    val rowIncrease: String?,
    val rowDecrease: String?,
    val explanation: Map<String, String>,
    val legalRef: String,
    val verify: Boolean,
)
