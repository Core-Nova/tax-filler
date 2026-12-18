// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `InterviewResponseStep` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class InterviewResponseStep(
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
    val page: InterviewResponseStepPage? = null,
    val outcome: Outcome? = null,
    val outcomeQuestion: String? = null,
)
