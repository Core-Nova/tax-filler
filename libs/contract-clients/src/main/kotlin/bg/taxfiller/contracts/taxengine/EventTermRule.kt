// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `EventTermRule` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class EventTermRule(
    val days: Int? = null,
    val workingDays: Int? = null,
    val months: Int? = null,
    val dueInMonths: Int? = null,
    val dueDay: String? = null,
    val given: Boolean,
    val before: Boolean,
)
