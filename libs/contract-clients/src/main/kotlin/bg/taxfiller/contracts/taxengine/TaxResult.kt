// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `TaxResult` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class TaxResult(
    val rate: String,
    val due: String,
    val withheld: String,
    val advancePaid: String,
    val credits: String,
    val afterDeductions: String,
    val result: String,
    val discount: TaxResultDiscount,
)
