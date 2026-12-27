// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CivilContractResult` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CivilContractResult(
    val period: String,
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val result: CivilContractComputed,
    val verify: List<PayrollNote>,
    val notChecked: List<PayrollNote>,
)
