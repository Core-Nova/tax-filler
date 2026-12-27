// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `AdvanceTaxSums` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AdvanceTaxSums(
    val income: String,
    val expenses: String,
    val taxable: String,
    val contributions: String,
    val base: String,
    val tax: String,
    val withheld: String,
    val paid: String,
)
