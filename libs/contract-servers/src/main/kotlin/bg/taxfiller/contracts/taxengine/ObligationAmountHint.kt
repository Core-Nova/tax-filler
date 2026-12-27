// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `ObligationAmountHint` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ObligationAmountHint(
    val key: String,
    val title: Map<String, String>,
    val value: String,
    val unit: String,
    val legalRef: String? = null,
    val verify: Boolean,
)
