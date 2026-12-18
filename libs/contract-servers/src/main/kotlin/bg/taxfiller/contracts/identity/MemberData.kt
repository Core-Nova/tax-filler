// GENERATED from contracts/openapi/identity.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.identity

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `MemberData` of contracts/openapi/identity.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class MemberData(
    val userId: UUID,
    val roles: List<String>,
    val team: String?,
    val joinedAt: Instant,
    val deactivatedAt: Instant?,
    val handoverTo: UUID?,
)
