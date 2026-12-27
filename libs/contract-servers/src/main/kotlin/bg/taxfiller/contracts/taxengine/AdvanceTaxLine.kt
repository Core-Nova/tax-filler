// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `AdvanceTaxLine` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AdvanceTaxLine(
    val kind: String,
    val name: Map<String, String>,
    val group: String,
    val ref: String?,
    val amount: String,
    val expensePercent: String,
    val expenses: String,
    val taxable: String,
    val payerWithholds: Boolean,
    val withheld: String,
    val explanation: Map<String, String>,
    val legalRef: String,
)
