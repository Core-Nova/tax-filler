// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `Outcome` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Outcome(
    val key: String,
    val `when`: Map<String, Any?>? = null,
    val needsReturn: Boolean,
    val reason: String,
    val title: Map<String, String>,
    val text: Map<String, String>,
    val verify: Boolean? = null,
)
