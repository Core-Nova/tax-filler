// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `ApprovalData` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ApprovalData(
    val jobId: UUID,
    val clientId: UUID,
    val entityId: UUID? = null,
    val title: String? = null,
    val documentIds: List<UUID>? = null,
    val question: String? = null,
    val answeredAt: Instant? = null,
    val reminders: Int? = null,
    val caseId: UUID? = null,
)
