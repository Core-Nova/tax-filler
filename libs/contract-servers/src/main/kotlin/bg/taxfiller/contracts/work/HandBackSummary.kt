// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `HandBackSummary` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class HandBackSummary(
    val from: LocalDate,
    val to: LocalDate,
    val coverId: UUID?,
    val taskIds: List<UUID>,
    val tasksDone: Int,
    val tasksOpen: Int,
)
