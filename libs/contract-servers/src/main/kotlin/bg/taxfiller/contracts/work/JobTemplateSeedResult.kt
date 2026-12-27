// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `JobTemplateSeedResult` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class JobTemplateSeedResult(
    val created: List<JobTemplateSeedResultCreatedItem>,
    val skipped: List<String>,
    val ruleFallbacks: List<JobTemplateSeedResultRuleFallbacksItem>,
)
