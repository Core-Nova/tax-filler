// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `Equalisation` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Equalisation(
    val months: List<EqualisationMonthsItem>,
    val activityIncome: String,
    val employmentIncome: String,
    val minimumTotal: String,
    val maximumTotal: String,
    val insurableIncome: String,
    val limit: String,
    val pensionDue: String,
    val healthDue: String,
    val sicknessDue: String? = null,
    val contributionsDue: String,
    val advancePaid: String,
    val balance: String,
    val refs: List<String>,
)
