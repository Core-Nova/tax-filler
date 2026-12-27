// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollComparison` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollComparison(
    val previousGross: String? = null,
    val changeExplained: Boolean? = null,
    val sheetNet: String? = null,
    val garnishmentLimit: String? = null,
    val leaveBalance: Int? = null,
    val unpaidDaysBefore: Int? = null,
)
