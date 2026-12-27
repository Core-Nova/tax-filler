// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporateReturnResult` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateReturnResult(
    val basis: CorporateBasis,
    val entityKind: String,
    val returnForm: String,
    val fileAvailable: Boolean,
    val fileNote: Map<String, String>,
    val result: CorporateReturnComputed,
)
