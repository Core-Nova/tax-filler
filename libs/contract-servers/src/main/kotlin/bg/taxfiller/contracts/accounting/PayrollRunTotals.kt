// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollRunTotals` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollRunTotals(
    val people: Int,
    val gross: String,
    val nonTaxable: String,
    val employeeContributions: String,
    val tax: String,
    val deductions: String,
    val net: String,
    val employerContributions: String,
    val employerCost: String,
    val accounts: List<PayrollAccountSum>,
)
