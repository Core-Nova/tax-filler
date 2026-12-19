// GENERATED from contracts/openapi/conversation.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.conversation

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `MailData` of contracts/openapi/conversation.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class MailData(
    val clientId: UUID,
    val entityId: UUID? = null,
    val threadId: UUID? = null,
    val mailboxId: UUID? = null,
    val templateId: UUID? = null,
    val to: List<String>,
    val cc: List<String>? = null,
    val subject: String? = null,
    val body: String? = null,
    val attachments: List<AttachmentRef>? = null,
    val authorId: String? = null,
    val sendAt: Instant? = null,
    val sentAt: Instant? = null,
    val deliveredAt: Instant? = null,
    val openedAt: Instant? = null,
    val bouncedAt: Instant? = null,
    val bounceClass: String? = null,
)
