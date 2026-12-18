// GENERATED from contracts/openapi/identity.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.identity

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `AdminUser` of contracts/openapi/identity.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AdminUser(
    val id: UUID,
    val email: String,
    val status: String,
    val roles: List<String>,
    val createdAt: Instant,
    val lastSignInAt: Instant?,
    val mfaEnabled: Boolean,
    val signInMethods: List<String>,
)
