// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `VatFinding` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatFinding(
    val code: String,
    val severity: String,
    val ledger: String? = null,
    val row: Int? = null,
    val entryId: String? = null,
    val column: String? = null,
    val cell: String? = null,
    val file: String? = null,
    val text: BgEn,
    val legalRef: String? = null,
)
