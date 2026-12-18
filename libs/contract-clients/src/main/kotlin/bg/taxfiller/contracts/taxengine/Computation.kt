// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `Computation` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Computation(
    val taxYear: Int,
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val incomes: List<Income>,
    val transfers: List<Transfer>,
    val securities: SecuritiesTable? = null,
    val totalBase: String,
    val reliefs: List<Relief>,
    val totalReliefs: String,
    val taxableBase: String,
    val tax: TaxResult,
    val equalisation: Equalisation? = null,
    val partI: ComputationPartI,
    val formRows: List<FormRow>,
    val appendices: List<String>,
    val attachments: List<ComputationAttachmentsItem>,
    val steps: List<Step>,
    val issues: List<Issue>,
    val verify: List<String>,
)
