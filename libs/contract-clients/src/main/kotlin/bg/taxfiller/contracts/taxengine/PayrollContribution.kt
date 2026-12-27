// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollContribution` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollContribution(
    val kind: String,
    val name: Map<String, String>,
    val base: String,
    val employerPercent: String,
    val employeePercent: String,
    val employer: String,
    val employee: String,
    val explanation: Map<String, String>,
    val legalRef: String?,
)
