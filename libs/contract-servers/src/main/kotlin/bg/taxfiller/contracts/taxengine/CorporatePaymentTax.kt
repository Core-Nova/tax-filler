// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporatePaymentTax` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporatePaymentTax(
    val ref: String,
    val kind: String,
    val name: Map<String, String>,
    val period: String,
    val amount: String,
    val percent: String,
    val treatyApplied: Boolean,
    val tax: String,
    val net: String,
    val explanation: Map<String, String>,
    val legalRef: String,
)
