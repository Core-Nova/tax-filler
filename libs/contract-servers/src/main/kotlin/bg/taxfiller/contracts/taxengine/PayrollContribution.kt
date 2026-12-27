// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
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
