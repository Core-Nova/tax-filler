// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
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
)
