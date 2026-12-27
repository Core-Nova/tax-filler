// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `FixedAssetCreate` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FixedAssetCreate(
    val entityId: UUID,
    val inventoryNumber: String,
    val name: String,
    val acquiredOn: LocalDate,
    val inUseFrom: LocalDate? = null,
    val cost: String,
    val assetAccountId: UUID,
    val depreciationAccountId: UUID,
    val expenseAccountId: UUID,
    val accounting: AccountingPlan? = null,
    val tax: TaxPlan? = null,
    val depreciatedBefore: String? = null,
    val document: BookDocument? = null,
)
