// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `AdvanceTaxForm` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AdvanceTaxForm(
    val code: String,
    val name: Map<String, String>,
    val legalRef: String,
    val fileAvailable: Boolean,
    val fileNote: Map<String, String>,
    val filingNote: Map<String, String>,
)
