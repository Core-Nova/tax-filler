// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `VatCell` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatCell(
    val cell: String,
    val field: String,
    val name: Map<String, String>,
    val amount: String,
    val entered: Boolean,
    val explanation: Map<String, String>,
    val parts: List<VatCellPart>,
    val verify: Boolean,
)
