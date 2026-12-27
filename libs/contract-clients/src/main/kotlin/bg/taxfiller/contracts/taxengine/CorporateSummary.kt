// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporateSummary` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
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
