// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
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
