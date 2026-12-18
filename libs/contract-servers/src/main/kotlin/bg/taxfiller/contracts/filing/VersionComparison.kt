// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `VersionComparison` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VersionComparison(
    val from: Int,
    val to: Int,
    val complete: Boolean,
    val answers: List<AnswerDiff>,
    val formRows: List<FormRowDiff>? = null,
    val versionsWithoutComputation: List<Int>,
)
