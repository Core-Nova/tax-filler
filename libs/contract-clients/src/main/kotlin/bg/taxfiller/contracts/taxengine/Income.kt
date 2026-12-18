// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `Income` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Income(
    val id: String,
    val category: String,
    val appendix: String,
    val refs: List<String>,
    val gross: String,
    val statutoryExpenses: String,
    val contributions: String,
    val taxable: String,
    val taxWithheld: String,
    val advancePaid: String,
    val code: String? = null,
    val expenseRate: String? = null,
    val payerEik: String? = null,
    val payerName: String? = null,
)
