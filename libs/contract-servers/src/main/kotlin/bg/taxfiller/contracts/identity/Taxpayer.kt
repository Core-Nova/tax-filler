// GENERATED from contracts/openapi/identity.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.identity

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `Taxpayer` of contracts/openapi/identity.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Taxpayer(
    val id: UUID,
    val kind: String,
    val ownerUserId: UUID?,
    val workspaceId: UUID?,
    val claimedBy: UUID?,
    val createdAt: Instant,
    val archivedAt: Instant?,
)
