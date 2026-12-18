// GENERATED from contracts/openapi/conversation.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.conversation

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `FirmMailSettings` of contracts/openapi/conversation.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FirmMailSettings(
    val configured: Boolean,
    val localPart: String? = null,
    val displayName: String? = null,
    val address: String? = null,
    val fromAddress: String? = null,
    val mailboxId: UUID? = null,
    val customDomain: String? = null,
    val customLocalPart: String? = null,
    val domainStatus: String,
    val records: List<DomainRecord>,
    val checkedAt: Instant? = null,
    val verifiedAt: Instant? = null,
    val updatedAt: Instant? = null,
)
