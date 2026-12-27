// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `VatCellLayout` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatCellLayout(
    val cell: String,
    val field: String,
    val name: Map<String, String>,
    val entered: Boolean,
    val explanation: Map<String, String>,
    val verify: Boolean,
)
