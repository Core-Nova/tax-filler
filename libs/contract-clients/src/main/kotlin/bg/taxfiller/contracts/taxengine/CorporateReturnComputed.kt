// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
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
