// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `LinkResult` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class LinkResult(
    val totalBase: String? = null,
    val taxableBase: String? = null,
    val taxDue: String? = null,
    val withheld: String? = null,
    val credits: String? = null,
    val advancePaid: String? = null,
    val result: String? = null,
)
