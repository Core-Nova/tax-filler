// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporateYearPatch` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateYearPatch(
    val entityKind: String? = null,
    val statements: CorporateStatements? = null,
    val adjustments: List<CorporateAdjustment>? = null,
    val assets: List<CorporateAsset>? = null,
    val otherDepreciation: String? = null,
    val donations: List<CorporateDonation>? = null,
    val interest: CorporateInterest? = null,
    val losses: List<CorporateLoss>? = null,
    val openDifferences: List<CorporateOpenDifference>? = null,
    val expenseTax: CorporateExpenseTax? = null,
    val advances: CorporateAdvances? = null,
    val relief: String? = null,
)
