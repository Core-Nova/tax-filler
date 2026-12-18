// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `RegisteredPack` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class RegisteredPack(
    val id: UUID,
    val country: String,
    val taxYear: Int,
    val packVersion: String,
    val checksum: String,
    val status: String,
    val effectiveStatus: String,
    val served: Boolean,
    val source: String,
    val opensAt: Instant?,
    val closesAt: Instant?,
    val createdAt: Instant,
    val statusChangedAt: Instant,
    val publishedBy: String?,
    val publishedAt: Instant?,
    val approvedBy: String?,
    val approvedAt: Instant?,
)
