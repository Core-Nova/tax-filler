// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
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
