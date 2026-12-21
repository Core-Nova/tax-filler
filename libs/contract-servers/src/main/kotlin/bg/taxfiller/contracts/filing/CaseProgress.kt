// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant

/** `CaseProgress` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CaseProgress(
    val blocks: List<CaseProgressBlocksItem>,
    val answered: Int,
    val total: Int,
    val complete: Boolean,
    val submittedAt: Instant?,
    val locked: Boolean,
    val lockReason: String?,
)
