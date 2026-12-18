// GENERATED from contracts/openapi/identity.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.identity

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant

/** `BreakGlassSession` of contracts/openapi/identity.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class BreakGlassSession(
    val id: String,
    val ticket: String,
    val reason: String,
    val requestedBy: String,
    val userId: String,
    val status: String,
    val decidedBy: String? = null,
    val createdAt: Instant,
    val decidedAt: Instant? = null,
    val openedAt: Instant? = null,
    val expiresAt: Instant? = null,
    val endedAt: Instant? = null,
)
