// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `Transfer` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Transfer(
    val id: String,
    val kind: String,
    val refs: List<String>,
    val proceeds: String,
    val cost: String,
    val gain: String,
    val exemptGain: String,
    val exemption: String?,
    val code: String,
    val statutoryExpenses: String? = null,
    val received: String? = null,
    val taxable: String? = null,
)
