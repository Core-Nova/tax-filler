// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `VatMonthView` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatMonthView(
    val period: VatPeriod,
    val sales: VatLedgerSummary,
    val purchases: VatLedgerSummary,
    val missing: List<VatMissingItem>,
    val `return`: VatReturn?,
    val engineProblem: String? = null,
    val snapshotRevision: Int? = null,
)
