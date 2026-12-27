// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporatePersonalUse` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporatePersonalUse(
    val kind: String,
    val cost: String,
    val method: String? = null,
    val privateUnits: Int? = null,
    val totalUnits: Int? = null,
    val ref: String? = null,
)
