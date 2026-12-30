// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CivilContractComputed` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CivilContractComputed(
    val income: String,
    val expensePercent: String,
    val expenses: String,
    val base: String,
    val insurance: String,
    val insurable: String,
    val contributions: List<PayrollContribution>,
    val tax: PayrollTax,
    val employeeContributions: String,
    val payerContributions: String,
    val paidOut: String,
    val payerCost: String,
    val findings: List<PayrollFinding>? = null,
)
