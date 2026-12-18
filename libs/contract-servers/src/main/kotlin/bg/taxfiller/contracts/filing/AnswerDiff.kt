// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `AnswerDiff` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AnswerDiff(
    val key: String,
    val change: String,
    val before: Any? = null,
    val after: Any? = null,
)
