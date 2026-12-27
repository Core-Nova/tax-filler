// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PersonObligation` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PersonObligation(
    val key: String,
    val code: String,
    val title: Map<String, String>,
    val actions: List<String>,
    val authority: String,
    val recurrence: String,
    val optional: Boolean,
    val reasons: List<PersonObligationReasonsItem>,
    val next: ObligationDate? = null,
    val dates: List<ObligationDate>,
    val needsDate: String? = null,
    val legalRef: String,
    val note: Map<String, String>? = null,
    val documents: List<PersonObligationDocumentsItem>,
    val amounts: List<ObligationAmountHint>,
    val penalty: PersonObligationPenalty? = null,
    val support: PersonObligationSupport,
    val verify: Boolean,
)
