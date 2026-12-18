// GENERATED from contracts/openapi/work.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `TaskData` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class TaskData(
    val title: String,
    val clientId: UUID? = null,
    val entityId: UUID? = null,
    val jobId: UUID? = null,
    val assigneeId: UUID? = null,
    val due: LocalDate? = null,
    val priority: String? = null,
    val templateKey: String? = null,
    val note: String? = null,
    val source: String? = null,
    val sourceRef: String? = null,
    val coveredFor: UUID? = null,
)
