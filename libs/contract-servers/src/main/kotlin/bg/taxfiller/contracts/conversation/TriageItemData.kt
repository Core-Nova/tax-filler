// GENERATED from contracts/openapi/conversation.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.conversation

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `TriageItemData` of contracts/openapi/conversation.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class TriageItemData(
    val mailboxId: UUID? = null,
    val threadId: UUID? = null,
    val messageId: UUID? = null,
    val fromAddress: String? = null,
    val subject: String? = null,
    val receivedAt: Instant? = null,
    val attachmentCount: Int? = null,
    val clientId: UUID? = null,
    val entityId: UUID? = null,
    val assigneeId: UUID? = null,
    val coveredFor: UUID? = null,
    val snoozedUntil: Instant? = null,
    val firstReplyAt: Instant? = null,
    val firstReplyDueAt: Instant? = null,
    val overdue: Boolean? = null,
    val resolution: String? = null,
    val taskId: UUID? = null,
    val taskTitle: String? = null,
    val priority: String? = null,
    val mailId: UUID? = null,
)
