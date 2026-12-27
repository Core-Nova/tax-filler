// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporateAssetYear` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateAssetYear(
    val ref: String,
    val category: String,
    val taxValue: String,
    val highestPercent: String,
    val percent: String,
    val months: Int,
    val depreciation: String,
    val accumulated: String,
    val left: String,
)
