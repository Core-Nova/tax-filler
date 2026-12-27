// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporateAssetYear` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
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
