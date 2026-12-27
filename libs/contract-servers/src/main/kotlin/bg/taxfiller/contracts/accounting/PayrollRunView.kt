// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollRunView` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollRunView(
    val run: PayrollRun,
    val missing: List<PayrollMissingItem>,
    val stale: Boolean,
    val snapshotRevision: Int?,
    val payslips: List<PayslipSummary>,
    val findings: List<PayrollFinding>,
    val verify: List<EngineNote>,
    val notChecked: List<EngineNote>,
    val hasCorrection: Boolean,
)
