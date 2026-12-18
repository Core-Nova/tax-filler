// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `SecuritiesTable` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class SecuritiesTable(
    val rows: List<SecuritiesTableRowsItem>,
    val gains: String,
    val losses: String,
    val net: String,
    val expenses: String,
    val taxable: String,
    val refs: List<String>,
)
