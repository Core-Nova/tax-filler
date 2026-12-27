// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `VatColumn` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatColumn(
    val column: String,
    val field: String,
    val name: Map<String, String>,
    val amount: Boolean,
    val cell: String?,
    val inTotalOf: String?,
    val verify: Boolean,
)
