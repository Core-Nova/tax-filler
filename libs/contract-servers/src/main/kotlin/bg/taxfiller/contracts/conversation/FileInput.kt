// GENERATED from contracts/openapi/conversation.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.conversation

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `FileInput` of contracts/openapi/conversation.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FileInput(
    val clientId: UUID,
    val entityId: UUID? = null,
    val saveAttachments: Boolean? = null,
)
