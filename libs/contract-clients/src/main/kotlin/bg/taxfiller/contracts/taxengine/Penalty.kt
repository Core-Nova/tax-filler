// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `Penalty` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Penalty(
    val key: String,
    val legalRef: String,
    val min: String?,
    val max: String?,
    val repeatMax: String?,
    val convertedFrom: PenaltyConvertedFrom?,
    val interest: String? = null,
    val note: Map<String, String>? = null,
    val amounts: List<PenaltyAmount>? = null,
    val verify: Boolean,
)
