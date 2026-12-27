// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporateExpenseTax` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateExpenseTax(
    val representative: String? = null,
    val social: List<CorporateSocialExpense>? = null,
    val personalUse: List<CorporatePersonalUse>? = null,
    val publicDebts: Boolean? = null,
    val taxedByCompany: Boolean? = null,
)
