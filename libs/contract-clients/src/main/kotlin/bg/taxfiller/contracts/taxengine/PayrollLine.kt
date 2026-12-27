// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollLine` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollLine(
    val kind: String,
    val name: Map<String, String>,
    val days: Int?,
    val base: String?,
    val percent: String?,
    val amount: String,
    val insurable: Boolean,
    val taxable: Boolean,
    val paid: Boolean,
    val explanation: Map<String, String>?,
    val legalRef: String?,
)
