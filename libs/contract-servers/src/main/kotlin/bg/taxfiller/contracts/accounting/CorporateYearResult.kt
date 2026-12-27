// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporateYearResult` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateYearResult(
    val summary: CorporateSummary,
    val workingPaper: List<CorporateLine>,
    val assets: List<CorporateAssetYear>,
    val losses: List<CorporateLossYear>,
    val differences: List<CorporateDifference>,
    val interest: CorporateForecastInterest?,
    val due: List<CorporateDue>,
    val findings: List<CorporateFinding>,
    val blocked: Boolean,
)
