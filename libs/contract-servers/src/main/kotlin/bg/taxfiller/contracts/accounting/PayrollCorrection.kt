// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollCorrection` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollCorrection(
    val ofRevision: Int,
    val declaration1: List<PayrollDeclaration1Row>,
    val accounts: List<PayrollAccountChange>,
    val findings: List<PayrollFinding>,
    val verify: List<EngineNote>,
)
