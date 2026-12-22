// GENERATED from contracts/openapi/identity.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.identity

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `Invitation` of contracts/openapi/identity.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Invitation(
    val id: UUID,
    val status: String,
    val scopes: List<String>,
    val taxYears: List<Int>,
    val countries: List<String>,
    val grantExpiresAt: Instant,
    val expiresAt: Instant,
    val createdAt: Instant,
)
