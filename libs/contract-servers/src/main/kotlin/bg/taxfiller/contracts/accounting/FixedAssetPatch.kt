// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `FixedAssetPatch` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FixedAssetPatch(
    val inventoryNumber: String? = null,
    val name: String? = null,
    val acquiredOn: LocalDate? = null,
    val inUseFrom: LocalDate? = null,
    val cost: String? = null,
    val assetAccountId: UUID? = null,
    val depreciationAccountId: UUID? = null,
    val expenseAccountId: UUID? = null,
    val accounting: AccountingPlan? = null,
    val tax: TaxPlan? = null,
    val depreciatedBefore: String? = null,
    val document: BookDocument? = null,
)
