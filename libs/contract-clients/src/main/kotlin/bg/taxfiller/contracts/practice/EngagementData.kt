// GENERATED from contracts/openapi/practice.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `EngagementData` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class EngagementData(
    val entityId: UUID,
    val serviceKey: String,
    val from: LocalDate,
    val to: LocalDate? = null,
    val fee: Money,
    val feeUnit: String? = null,
    val minimumFee: Money? = null,
    val percent: String? = null,
    val percentOf: String? = null,
    val documentBands: List<DocumentBand>? = null,
    val period: String? = null,
    val proposalId: UUID? = null,
)
