// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `AdvanceTaxLayout` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AdvanceTaxLayout(
    val taxYear: Int,
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val kinds: List<AdvanceTaxKind>,
    val quarters: List<AdvanceTaxQuarterDate>,
    val noAdvance: Map<String, String>,
)
