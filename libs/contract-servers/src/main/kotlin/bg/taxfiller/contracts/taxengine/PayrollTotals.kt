// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollTotals` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollTotals(
    val gross: String,
    val nonTaxable: String,
    val employeeContributions: String,
    val tax: String,
    val deductions: String,
    val net: String,
    val employerContributions: String,
    val employerCost: String,
)
