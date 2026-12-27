// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `PayslipSummary` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayslipSummary(
    val ref: UUID,
    val kind: String,
    val personId: UUID,
    val personName: String,
    val contractNumber: String?,
    val gross: String,
    val employeeContributions: String,
    val tax: String,
    val net: String,
    val employerCost: String,
    val blocked: Boolean,
)
