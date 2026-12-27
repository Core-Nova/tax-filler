// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollIncomeTax` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollIncomeTax(
    val taxable: String,
    val contributions: String,
    val relief: String,
    val base: String,
    val percent: String,
    val amount: String,
    val withheld: String,
    val explanation: BgEn,
    val legalRef: String?,
)
