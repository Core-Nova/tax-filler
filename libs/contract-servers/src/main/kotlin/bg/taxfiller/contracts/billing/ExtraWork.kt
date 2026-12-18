// GENERATED from contracts/openapi/billing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.billing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `ExtraWork` of contracts/openapi/billing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ExtraWork(
    val id: UUID,
    val type: String,
    val version: Int,
    val firmId: UUID,
    val data: ExtraWorkData,
    val status: ExtraWorkStatus,
    val actions: List<Action>,
    val lock: Lock?,
    val links: Map<String, String>? = null,
    val createdAt: Instant? = null,
    val updatedAt: Instant? = null,
)
