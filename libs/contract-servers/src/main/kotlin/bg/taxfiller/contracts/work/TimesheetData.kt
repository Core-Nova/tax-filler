// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `TimesheetData` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class TimesheetData(
    val memberId: UUID? = null,
    val week: String? = null,
    val totalMinutes: Int? = null,
    val billableMinutes: Int? = null,
    val entryIds: List<UUID>? = null,
    val submittedAt: Instant? = null,
    val approvedBy: UUID? = null,
)
