// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `PlannerItem` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PlannerItem(
    val kind: String,
    val id: UUID,
    val title: String,
    val clientId: UUID? = null,
    val due: LocalDate? = null,
    val status: String,
    val hoursLeft: String? = null,
)
