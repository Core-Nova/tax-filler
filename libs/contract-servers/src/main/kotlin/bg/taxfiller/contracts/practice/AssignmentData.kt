// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `AssignmentData` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AssignmentData(
    val clientId: UUID,
    val leadId: UUID,
    val backupId: UUID? = null,
    val teamIds: List<UUID>? = null,
    val restricted: Boolean? = null,
)
