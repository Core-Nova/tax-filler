// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollPayLine` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollPayLine(
    val kind: String,
    val name: BgEn,
    val days: Int?,
    val base: String?,
    val percent: String?,
    val amount: String,
    val insurable: Boolean,
    val taxable: Boolean,
    val paid: Boolean,
    val explanation: BgEn?,
    val legalRef: String?,
)
