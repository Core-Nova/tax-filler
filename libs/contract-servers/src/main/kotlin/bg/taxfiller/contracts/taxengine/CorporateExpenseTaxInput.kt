// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporateExpenseTaxInput` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateExpenseTaxInput(
    val representative: String? = null,
    val social: List<CorporateSocialExpense>? = null,
    val personalUse: List<CorporatePersonalUse>? = null,
    val publicDebts: Boolean? = null,
    val taxedByCompany: Boolean? = null,
)
