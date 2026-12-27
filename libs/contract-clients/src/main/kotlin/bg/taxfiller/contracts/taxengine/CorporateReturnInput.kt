// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporateReturnInput` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateReturnInput(
    val entityKind: String,
    val statements: CorporateStatements,
    val adjustments: List<CorporateAdjustment>? = null,
    val depreciation: CorporateDepreciation? = null,
    val donations: List<CorporateDonation>? = null,
    val interest: CorporateInterest? = null,
    val losses: List<CorporateLossInput>? = null,
    val openDifferences: List<CorporateOpenDifference>? = null,
    val expenseTax: CorporateExpenseTaxInput? = null,
    val advances: CorporateAdvancesMade? = null,
    val relief: String? = null,
)
