// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `TrialBalance` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class TrialBalance(
    val from: String,
    val to: String,
    val currency: String,
    val rows: List<TrialBalanceRow>,
    val opening: Sides,
    val turnover: Sides,
    val closing: Sides,
    val balanced: Boolean,
)
