// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollComputedCivil` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollComputedCivil(
    val pack: PayrollPackInfo,
    val income: String,
    val expensePercent: String,
    val expenses: String,
    val base: String,
    val insurance: String,
    val insurable: String,
    val contributions: List<PayrollContributionLine>,
    val tax: PayrollIncomeTax,
    val employeeContributions: String,
    val payerContributions: String,
    val paidOut: String,
    val payerCost: String,
    val findings: List<PayrollFinding>? = null,
    val verify: List<EngineNote>,
    val notChecked: List<EngineNote>,
)
