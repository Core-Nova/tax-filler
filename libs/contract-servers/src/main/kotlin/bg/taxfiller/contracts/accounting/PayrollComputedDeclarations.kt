// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollComputedDeclarations` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollComputedDeclarations(
    val pack: PayrollPackInfo,
    val blocked: Boolean,
    val declaration1: List<PayrollDeclaration1Row>,
    val declaration6: List<PayrollDeclaration6Column>,
    val accounts: List<PayrollAccountSum>,
    val fileAvailable: Boolean,
    val fileNote: BgEn,
    val findings: List<PayrollFinding>,
    val verify: List<EngineNote>,
    val notChecked: List<EngineNote>,
)
