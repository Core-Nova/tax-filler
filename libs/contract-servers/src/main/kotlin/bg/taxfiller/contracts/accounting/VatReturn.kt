// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `VatReturn` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatReturn(
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val blocked: Boolean,
    val cells: List<VatReturnCell>,
    val sales: VatLedgerTotals,
    val purchases: VatLedgerTotals,
    val viesRequired: Boolean,
    val vies: List<VatViesLine>,
    val outcome: VatReturnOutcome,
    val findings: List<VatFinding>,
    val verify: List<EngineNote>,
    val notChecked: List<EngineNote>,
)
