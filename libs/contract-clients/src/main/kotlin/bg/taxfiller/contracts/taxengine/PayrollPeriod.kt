// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollPeriod` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollPeriod(
    val from: String,
    val to: String,
    val cap: String,
    val selfInsuredMinimum: String,
    val minimumWage: String,
    val minimumHourlyWage: String,
    val foodVoucherTaxFree: String,
    val legalRef: String,
)
