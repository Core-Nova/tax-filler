// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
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
