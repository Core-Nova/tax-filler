// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.math.BigDecimal
import java.util.UUID

/** `CapacityReportRowsItem` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CapacityReportRowsItem(
    val memberId: UUID,
    val week: String,
    val capacityHours: BigDecimal,
    val plannedHours: BigDecimal,
    val absenceHours: BigDecimal? = null,
)
