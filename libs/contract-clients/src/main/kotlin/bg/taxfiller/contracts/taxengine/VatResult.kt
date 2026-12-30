// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `VatResult` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatResult(
    val outcome: String,
    val toPay: String,
    val toRecover: String,
    val coveredByCredit: String,
    val payable: String,
    val refundRequested: String,
    val carriedBefore: String,
    val carriedAfter: String,
    val openCredits: List<VatOpenCredit>? = null,
)
