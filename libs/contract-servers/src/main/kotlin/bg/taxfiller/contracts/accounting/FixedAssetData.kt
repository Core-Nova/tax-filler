// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `FixedAssetData` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FixedAssetData(
    val entityId: UUID,
    val clientId: UUID,
    val inventoryNumber: String,
    val name: String,
    val acquiredOn: LocalDate,
    val inUseFrom: LocalDate?,
    val cost: String,
    val assetAccountId: UUID,
    val depreciationAccountId: UUID,
    val expenseAccountId: UUID,
    val accounting: AccountingPlan?,
    val tax: TaxPlan?,
    val depreciatedBefore: String,
    val document: BookDocument?,
    val disposal: AssetDisposal?,
)
