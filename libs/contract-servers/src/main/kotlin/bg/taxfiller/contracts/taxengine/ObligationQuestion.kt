// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `ObligationQuestion` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ObligationQuestion(
    val key: String,
    val type: String,
    val text: Map<String, String>,
    val help: Map<String, String>? = null,
    val options: List<ObligationQuestionOptionsItem>,
    val askWhen: List<ObligationQuestionAskWhenItem>,
    val optional: Boolean,
    val amounts: List<ObligationAmountHint>,
)
