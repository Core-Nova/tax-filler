// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `TimeEntryData` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class TimeEntryData(
    val memberId: UUID,
    val jobId: UUID? = null,
    val taskId: UUID? = null,
    val clientId: UUID? = null,
    val date: LocalDate,
    val minutes: Int,
    val billable: Boolean? = null,
    val note: String? = null,
    val week: String? = null,
    val source: String? = null,
)
