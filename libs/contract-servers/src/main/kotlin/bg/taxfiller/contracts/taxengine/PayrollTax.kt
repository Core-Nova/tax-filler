// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollTax` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollTax(
    val taxable: String,
    val contributions: String,
    val relief: String,
    val base: String,
    val percent: String,
    val amount: String,
    val withheld: String,
    val explanation: Map<String, String>,
    val legalRef: String?,
)
