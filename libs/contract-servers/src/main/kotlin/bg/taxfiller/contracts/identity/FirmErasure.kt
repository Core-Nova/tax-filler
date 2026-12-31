// GENERATED from contracts/openapi/identity.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.identity

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `FirmErasure` of contracts/openapi/identity.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FirmErasure(
    val id: UUID,
    val firmId: UUID,
    val clientId: UUID?,
    val status: String,
    val handover: String,
    val requestedBy: UUID,
    val requestedAt: Instant,
    val confirmedAt: Instant?,
    val notBefore: Instant?,
    val startedAt: Instant?,
    val completedAt: Instant?,
    val cancellable: Boolean,
    val services: List<FirmErasureService>,
)
