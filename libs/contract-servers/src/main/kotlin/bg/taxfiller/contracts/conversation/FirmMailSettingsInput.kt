// GENERATED from contracts/openapi/conversation.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.conversation

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `FirmMailSettingsInput` of contracts/openapi/conversation.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FirmMailSettingsInput(
    val localPart: String,
    val displayName: String,
    val mailboxId: UUID? = null,
    val customDomain: String? = null,
    val customLocalPart: String? = null,
)
