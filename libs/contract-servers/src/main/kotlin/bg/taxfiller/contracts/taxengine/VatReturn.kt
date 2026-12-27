// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `VatReturn` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatReturn(
    val period: String,
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val blocked: Boolean,
    val cells: List<VatCell>,
    val sales: VatLedgerTotals,
    val purchases: VatLedgerTotals,
    val vies: VatVies,
    val result: VatResult,
    val findings: List<VatFinding>,
    val verify: List<VatNote>,
    val notChecked: List<VatNote>,
)
