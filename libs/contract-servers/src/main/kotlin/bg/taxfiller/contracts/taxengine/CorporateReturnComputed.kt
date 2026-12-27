// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporateReturnComputed` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateReturnComputed(
    val summary: CorporateSummary,
    val workingPaper: List<CorporateLine>,
    val assets: List<CorporateAssetYear>,
    val losses: List<CorporateLossYear>,
    val differences: List<CorporateDifference>,
    val interest: CorporateForecastInterest?,
    val due: List<RuleDueDate>,
    val findings: List<RuleFinding>,
    val blocked: Boolean,
)
