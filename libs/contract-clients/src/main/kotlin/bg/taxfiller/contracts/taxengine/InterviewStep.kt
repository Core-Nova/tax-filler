// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `InterviewStep` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class InterviewStep(
    val question: Question?,
    val done: Boolean,
    val previous: String?,
    val progress: Progress,
    val blocks: List<BlockState>,
    val obsolete: List<String>,
    val packVersion: String,
    val packChecksum: String,
    val schemaVersion: Int,
    val blockStart: Boolean,
    val page: InterviewStepPage? = null,
    val outcome: Outcome? = null,
    val outcomeQuestion: String? = null,
)
