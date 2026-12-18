// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `NraLetter` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class NraLetter(
    val id: UUID,
    val type: String,
    val version: Int,
    val firmId: UUID,
    val data: NraLetterData,
    val status: NraLetterStatus,
    val actions: List<Action>,
    val lock: Lock?,
    val links: Map<String, String>? = null,
    val createdAt: Instant? = null,
    val updatedAt: Instant? = null,
)
