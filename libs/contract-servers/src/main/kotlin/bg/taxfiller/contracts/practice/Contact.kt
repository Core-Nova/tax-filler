// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `Contact` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Contact(
    val id: UUID,
    val type: String,
    val version: Int,
    val firmId: UUID,
    val data: ContactData,
    val status: ContactStatus,
    val actions: List<Action>,
    val lock: Lock?,
    val links: Map<String, String>? = null,
    val createdAt: Instant? = null,
    val updatedAt: Instant? = null,
)
