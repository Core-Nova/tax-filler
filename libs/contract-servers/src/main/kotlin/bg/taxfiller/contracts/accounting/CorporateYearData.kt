// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `CorporateYearData` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateYearData(
    val entityId: UUID,
    val clientId: UUID,
    val taxYear: Int,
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
    val computed: CorporateComputed?,
    val checked: VatStep?,
    val approved: VatStep?,
    val closed: VatStep?,
    val filed: VatFiling?,
    val reopenReason: String?,
    val closes: Int,
    val filedBefore: Boolean,
)
