// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollContributionLine` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollContributionLine(
    val kind: String,
    val name: BgEn,
    val base: String,
    val employerPercent: String,
    val employeePercent: String,
    val employer: String,
    val employee: String,
    val explanation: BgEn,
    val legalRef: String?,
)
