// GENERATED from contracts/openapi/conversation.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.conversation

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `MessageData` of contracts/openapi/conversation.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class MessageData(
    val threadId: UUID? = null,
    val clientId: UUID? = null,
    val direction: String? = null,
    val channel: String? = null,
    val authorKind: String? = null,
    val authorId: String? = null,
    val body: String,
    val attachments: List<AttachmentRef>? = null,
    val sentAt: Instant? = null,
    val about: String? = null,
)
