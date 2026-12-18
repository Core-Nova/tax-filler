// GENERATED from contracts/openapi/conversation.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.conversation

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `ConversationHandBack` of contracts/openapi/conversation.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ConversationHandBack(
    val from: LocalDate,
    val to: LocalDate,
    val coverId: UUID?,
    val triageItemIds: List<UUID>,
    val threadIds: List<UUID>,
    val itemsDone: Int,
    val itemsOpen: Int,
)
