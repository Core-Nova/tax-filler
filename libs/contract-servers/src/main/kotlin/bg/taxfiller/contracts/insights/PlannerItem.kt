// GENERATED from contracts/openapi/insights.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.insights

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `PlannerItem` of contracts/openapi/insights.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PlannerItem(
    val date: LocalDate,
    val kind: String,
    val refId: UUID,
    val memberId: UUID? = null,
    val clientId: UUID? = null,
    val state: String? = null,
    val startsAt: Instant? = null,
    val endsAt: Instant? = null,
)
