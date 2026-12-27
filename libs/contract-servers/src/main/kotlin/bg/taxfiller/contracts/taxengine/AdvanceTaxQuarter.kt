// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `AdvanceTaxQuarter` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AdvanceTaxQuarter(
    val quarter: Int,
    val period: String,
    val status: String,
    val explanation: Map<String, String>,
    val lines: List<AdvanceTaxLine>,
    val groups: List<AdvanceTaxGroup>,
    val sums: AdvanceTaxSums,
    val yearToDate: AdvanceTaxSums,
    val toPay: String,
    val overpaid: String,
    val due: RuleDueDate?,
    val cells: List<AdvanceTaxCell>,
)
