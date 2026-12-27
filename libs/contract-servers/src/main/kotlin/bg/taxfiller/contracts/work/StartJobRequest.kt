// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `StartJobRequest` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class StartJobRequest(
    val clientId: UUID,
    val entityId: UUID,
    val date: LocalDate,
    val engagementId: UUID? = null,
    val sendRequest: Boolean? = null,
)
