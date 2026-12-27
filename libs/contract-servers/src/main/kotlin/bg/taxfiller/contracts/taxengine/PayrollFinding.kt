// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollFinding` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollFinding(
    val code: String,
    val severity: String,
    val ref: String?,
    val field: String?,
    val column: Int?,
    val text: Map<String, String>,
    val legalRef: String?,
)
