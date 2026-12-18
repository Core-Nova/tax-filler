// GENERATED from contracts/openapi/conversation.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.conversation

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `ThreadData` of contracts/openapi/conversation.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ThreadData(
    val clientId: UUID? = null,
    val entityIds: List<UUID>? = null,
    val subject: String? = null,
    val channel: String? = null,
    val messageCount: Int? = null,
    val lastMessageAt: Instant? = null,
    val unreadCount: Int? = null,
    val attachmentsPending: Int? = null,
    val lastDirection: String? = null,
    val waitingSince: Instant? = null,
    val waiting: String? = null,
    val replyDueAt: Instant? = null,
    val overdue: Boolean? = null,
    val unreadForMe: Int? = null,
)
