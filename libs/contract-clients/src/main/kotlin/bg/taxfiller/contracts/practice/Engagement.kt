// GENERATED from contracts/openapi/practice.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `Engagement` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Engagement(
    val id: UUID,
    val type: String,
    val version: Int,
    val firmId: UUID,
    val data: EngagementData,
    val status: EngagementStatus,
    val actions: List<Action>,
    val lock: Lock?,
    val links: Map<String, String>? = null,
    val createdAt: Instant? = null,
    val updatedAt: Instant? = null,
)
