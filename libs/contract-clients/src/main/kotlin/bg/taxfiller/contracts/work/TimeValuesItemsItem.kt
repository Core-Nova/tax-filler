// GENERATED from contracts/openapi/work.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `TimeValuesItemsItem` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class TimeValuesItemsItem(
    val clientId: UUID? = null,
    val currency: String,
    val billableMinutes: Long,
    val billedMinutes: Long,
    val unratedMinutes: Long,
    val billableValue: String,
    val billedValue: String,
    val wipValue: String,
    val cost: String? = null,
    val costedMinutes: Long? = null,
)
