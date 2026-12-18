// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `LeadPage` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class LeadPage(
    val items: List<Lead>,
    val nextCursor: String?,
    val counts: Map<String, Int>? = null,
)
