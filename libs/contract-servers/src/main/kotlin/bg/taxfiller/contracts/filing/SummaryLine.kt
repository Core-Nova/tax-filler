// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `SummaryLine` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class SummaryLine(
    val kind: String? = null,
    val key: String? = null,
    val label: Map<String, String>?,
    val amount: String,
)
