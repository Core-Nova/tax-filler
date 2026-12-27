// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollResult` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollResult(
    val period: String,
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val blocked: Boolean,
    val days: PayrollDays,
    val lines: List<PayrollLine>,
    val insurable: PayrollInsurable,
    val contributions: List<PayrollContribution>,
    val tax: PayrollTax,
    val totals: PayrollTotals,
    val findings: List<PayrollFinding>,
    val verify: List<PayrollNote>,
    val notChecked: List<PayrollNote>,
)
