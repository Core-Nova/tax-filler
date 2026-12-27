// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollRate` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollRate(
    val kind: String,
    val fund: String,
    val group: String,
    val from: String?,
    val to: String?,
    val birthGroup: String?,
    val categories: List<Int>?,
    val insuredKinds: List<String>?,
    val employerPercent: String,
    val employeePercent: String,
    val legalRef: String,
)
