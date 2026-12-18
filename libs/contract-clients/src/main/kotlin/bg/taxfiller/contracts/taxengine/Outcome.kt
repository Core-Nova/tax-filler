// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `Outcome` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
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
