// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `PoaCopy` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PoaCopy(
    val poaId: UUID,
    val fileName: String,
    val mediaType: String,
    val document: String,
    val contentHash: String,
    val approvedAt: Instant,
    val withdrawnAt: Instant?,
)
