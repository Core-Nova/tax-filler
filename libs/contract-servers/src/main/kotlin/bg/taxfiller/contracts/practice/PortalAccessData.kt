// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `PortalAccessData` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PortalAccessData(
    val clientId: UUID,
    val contactId: UUID,
    val accountId: UUID? = null,
    val entityIds: List<UUID>? = null,
    val rights: List<String>,
    val invitedAt: Instant? = null,
    val invitationId: UUID? = null,
    val origin: String? = null,
)
