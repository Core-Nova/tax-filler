// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollInput` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollInput(
    val period: String,
    val contract: PayrollContract,
    val basicPay: String,
    val seniority: PayrollSeniority? = null,
    val items: List<PayrollItem>? = null,
    val absences: List<PayrollAbsence>? = null,
    val deductions: List<PayrollDeduction>? = null,
    val daysWorked: Int? = null,
    val earlierInsurable: String? = null,
    val reducedCapacity: Boolean? = null,
    val comparison: PayrollComparison? = null,
)
