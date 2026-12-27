// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollComputedPay` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollComputedPay(
    val pack: PayrollPackInfo,
    val blocked: Boolean,
    val days: PayrollPayDays,
    val lines: List<PayrollPayLine>,
    val insurable: PayrollInsurableIncome,
    val contributions: List<PayrollContributionLine>,
    val tax: PayrollIncomeTax,
    val totals: PayrollPayTotals,
    val findings: List<PayrollFinding>,
    val verify: List<EngineNote>,
    val notChecked: List<EngineNote>,
)
