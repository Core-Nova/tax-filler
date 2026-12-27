// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollDeclarations` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollDeclarations(
    val period: String,
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val blocked: Boolean,
    val declaration1: List<Declaration1Row>,
    val declaration6: List<Declaration6Column>,
    val accounts: List<PayrollAccountSum>,
    val fileAvailable: Boolean,
    val fileNote: Map<String, String>,
    val findings: List<PayrollFinding>,
    val verify: List<PayrollNote>,
    val notChecked: List<PayrollNote>,
)
