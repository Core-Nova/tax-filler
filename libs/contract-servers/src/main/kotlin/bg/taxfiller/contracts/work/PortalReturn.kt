// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `PortalReturn` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PortalReturn(
    val jobId: UUID,
    val caseId: UUID? = null,
    val year: Int? = null,
    val status: String,
    val due: LocalDate? = null,
    val nraNumber: String? = null,
    val filedAt: Instant? = null,
    val approvalId: UUID? = null,
    val holds: List<String>,
)
