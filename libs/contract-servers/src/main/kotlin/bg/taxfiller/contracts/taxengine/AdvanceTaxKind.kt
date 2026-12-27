// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `AdvanceTaxKind` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AdvanceTaxKind(
    val code: String,
    val name: Map<String, String>,
    val group: String,
    val groupName: Map<String, String>,
    val expensePercent: String,
    val legalRef: String,
)
