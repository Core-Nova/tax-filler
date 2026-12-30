// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollInsurable` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollInsurable(
    val pay: String,
    val outsideFloor: String? = null,
    val floorFullMonth: String?,
    val floor: String,
    val cap: String,
    val capLeft: String,
    val amount: String,
    val reason: String,
)
