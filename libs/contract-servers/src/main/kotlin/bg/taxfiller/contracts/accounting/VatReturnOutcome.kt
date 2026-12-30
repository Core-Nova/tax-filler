// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `VatReturnOutcome` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatReturnOutcome(
    val outcome: String,
    val payable: String,
    val refundRequested: String,
    val carriedBefore: String,
    val carriedAfter: String,
    val openCredits: List<VatOpenCredit>? = null,
)
