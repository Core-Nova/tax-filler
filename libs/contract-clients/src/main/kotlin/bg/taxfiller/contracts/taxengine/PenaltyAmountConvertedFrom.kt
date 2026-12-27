// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PenaltyAmountConvertedFrom` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PenaltyAmountConvertedFrom(
    val currency: String,
    val min: String? = null,
    val max: String? = null,
    val repeatMin: String? = null,
    val repeatMax: String? = null,
)
