// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `AdvanceTaxGroup` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AdvanceTaxGroup(
    val group: String,
    val name: Map<String, String>,
    val taxable: String,
    val contributions: String,
    val base: String,
    val percent: String,
    val tax: String,
    val explanation: Map<String, String>,
    val legalRef: String,
)
