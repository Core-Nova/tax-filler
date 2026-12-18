// GENERATED from contracts/openapi/identity.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.identity

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `ManagedClient` of contracts/openapi/identity.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ManagedClient(
    val taxpayerId: UUID,
    val workspaceId: UUID,
    val displayName: String,
    val status: String,
    val invited: Boolean,
    val createdAt: Instant,
    val archivedAt: Instant?,
    val claimedAt: Instant?,
)
