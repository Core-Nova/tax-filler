// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `Proposal` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Proposal(
    val documentId: UUID,
    val status: String,
    val docType: String? = null,
    val reason: String? = null,
    val receivedAt: Instant,
    val fields: List<ProposalField>,
    val warnings: List<Warning>,
)
