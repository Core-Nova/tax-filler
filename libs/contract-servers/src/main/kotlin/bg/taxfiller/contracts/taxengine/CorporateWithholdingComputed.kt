// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporateWithholdingComputed` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateWithholdingComputed(
    val payments: List<CorporatePaymentTax>,
    val periods: List<CorporateWithholdingPeriod>,
    val yearly: List<RuleDueDate>? = null,
    val amount: String,
    val tax: String,
    val net: String,
    val findings: List<RuleFinding>,
    val blocked: Boolean,
)
