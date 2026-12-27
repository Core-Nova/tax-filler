// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporateSummary` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateSummary(
    val accountingResult: String,
    val increases: String,
    val decreases: String,
    val taxResult: String,
    val taxProfit: String,
    val taxLoss: String,
    val lossUsed: String,
    val taxPercent: String,
    val tax: String,
    val relief: String,
    val annualTax: String,
    val advancesPaid: String,
    val toPay: String,
    val overpaid: String,
    val expenseTax: String,
    val interest: String,
    val totalDue: String,
)
