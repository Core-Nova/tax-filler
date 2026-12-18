// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CarryOverResponse` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CarryOverResponse(
    val from: String,
    val packVersion: String,
    val packChecksum: String,
    val suggestions: List<CarryOverSuggestion>,
    val skipped: List<CarryOverSkip>,
)
