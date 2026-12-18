// GENERATED from contracts/openapi/conversation.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.conversation

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `Feedback` of contracts/openapi/conversation.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Feedback(
    val id: UUID,
    val kind: String,
    val subjectId: UUID,
    val clientId: UUID,
    val requestedAt: Instant,
    val score: Int? = null,
    val comment: String? = null,
    val changeableUntil: Instant? = null,
)
