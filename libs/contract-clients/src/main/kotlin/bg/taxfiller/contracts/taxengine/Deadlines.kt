// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `Deadlines` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Deadlines(
    val taxYear: Int,
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val nonWorkingDaysApplied: Boolean,
    val deadlines: List<Deadline>,
    val obligations: List<Obligation>,
    val penalties: List<Penalty>,
    val corrections: List<CorrectionWindow>? = null,
    val events: List<DeadlineEvent>? = null,
    val facts: List<DeadlineFact>? = null,
    val holidays: HolidayCalendar? = null,
)
