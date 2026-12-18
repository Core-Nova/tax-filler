// GENERATED from contracts/openapi/compliance.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.compliance

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `TrainingEntry` of contracts/openapi/compliance.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class TrainingEntry(
    val memberId: UUID,
    val trainedOn: LocalDate,
    val topic: String,
    val hours: String? = null,
    val provider: String? = null,
    val id: UUID,
    val createdAt: Instant,
)
