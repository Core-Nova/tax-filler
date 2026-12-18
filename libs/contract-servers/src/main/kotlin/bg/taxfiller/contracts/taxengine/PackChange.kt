// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `PackChange` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PackChange(
    val id: UUID,
    val packId: UUID,
    val country: String,
    val taxYear: Int,
    val packVersion: String,
    val kind: String,
    val fromStatus: String,
    val toStatus: String,
    val opensAt: Instant?,
    val closesAt: Instant?,
    val requestedBy: String,
    val requestedAt: Instant,
    val state: String,
    val decidedBy: String?,
    val decidedAt: Instant?,
)
