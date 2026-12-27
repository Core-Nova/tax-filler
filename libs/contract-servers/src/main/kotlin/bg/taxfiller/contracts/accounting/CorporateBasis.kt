// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporateBasis` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateBasis(
    val taxYear: Int,
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val verify: List<EngineNote>,
    val notChecked: List<EngineNote>,
)
