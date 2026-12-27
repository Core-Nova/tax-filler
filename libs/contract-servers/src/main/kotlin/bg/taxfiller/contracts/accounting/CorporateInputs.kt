// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporateInputs` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateInputs(
    val entityKind: String,
    val statements: CorporateStatements?,
    val adjustments: List<CorporateAdjustment>,
    val assets: List<CorporateAsset>,
    val otherDepreciation: String,
    val donations: List<CorporateDonation>,
    val interest: CorporateInterest?,
    val losses: List<CorporateLoss>,
    val openDifferences: List<CorporateOpenDifference>,
    val expenseTax: CorporateExpenseTax?,
    val advances: CorporateAdvances?,
    val relief: String,
)
