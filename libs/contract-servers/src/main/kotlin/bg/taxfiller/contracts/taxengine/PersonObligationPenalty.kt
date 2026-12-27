// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PersonObligationPenalty` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PersonObligationPenalty(
    val key: String,
    val legalRef: String,
    val min: String? = null,
    val max: String? = null,
    val repeatMin: String? = null,
    val repeatMax: String? = null,
    val interest: String? = null,
    val note: Map<String, String>? = null,
    val verify: Boolean,
)
