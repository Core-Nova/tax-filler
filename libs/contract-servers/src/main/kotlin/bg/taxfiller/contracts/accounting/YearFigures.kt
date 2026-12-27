// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `YearFigures` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class YearFigures(
    val year: Int,
    val currency: String,
    val income: String,
    val expense: String,
    val result: String,
    val resultCarried: Boolean,
    val assets: String,
    val liabilities: String,
    val equity: String,
    val tags: List<TagAmount>,
    val depreciation: YearDepreciation,
    val accounts: List<TrialBalanceRow>,
)
