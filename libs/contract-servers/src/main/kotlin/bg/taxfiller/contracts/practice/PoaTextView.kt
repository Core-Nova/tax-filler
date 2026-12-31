// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `PoaTextView` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PoaTextView(
    val poaId: UUID,
    val text: PoaText?,
    val contentHash: String?,
    val missing: List<String>,
    val approval: PoaApproval?,
)
