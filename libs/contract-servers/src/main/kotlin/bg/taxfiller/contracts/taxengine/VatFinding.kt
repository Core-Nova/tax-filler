// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `VatFinding` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatFinding(
    val code: String,
    val severity: String,
    val ledger: String?,
    val row: Int?,
    val rowRef: String?,
    val column: String?,
    val cell: String?,
    val file: String?,
    val text: Map<String, String>,
    val legalRef: String?,
)
