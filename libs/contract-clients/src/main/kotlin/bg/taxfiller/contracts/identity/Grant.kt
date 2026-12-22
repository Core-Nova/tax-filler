// GENERATED from contracts/openapi/identity.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.identity

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `Grant` of contracts/openapi/identity.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Grant(
    val id: UUID,
    val clientUserId: UUID,
    val accountantUserId: UUID,
    val granteeKind: String,
    val firmId: UUID?,
    val scopes: List<String>,
    val taxYears: List<Int>,
    val countries: List<String>,
    val expiresAt: Instant,
    val status: String,
    val createdAt: Instant,
    val revokedAt: Instant?,
)
