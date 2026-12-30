// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollInsurableIncome` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollInsurableIncome(
    val pay: String,
    val floorFullMonth: String?,
    val floor: String,
    val cap: String,
    val capLeft: String,
    val amount: String,
    val reason: String,
    val outsideFloor: String? = null,
)
