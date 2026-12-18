// GENERATED from contracts/openapi/conversation.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.conversation

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant

/** `InboundMail` of contracts/openapi/conversation.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class InboundMail(
    val messageId: String,
    val inReplyTo: String? = null,
    val from: String,
    val to: List<String>,
    val subject: String? = null,
    val text: String? = null,
    val receivedAt: Instant,
    val attachments: List<InboundMailAttachmentsItem>? = null,
)
