// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `Deadline` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Deadline(
    val ruleKey: String,
    val title: Map<String, String>,
    val serviceKeys: List<String>,
    val entityKinds: List<String>,
    val period: String,
    val due: LocalDate,
    val effectiveDue: LocalDate? = null,
    val moves: Boolean? = null,
    val once: Boolean? = null,
    val optional: Boolean? = null,
    val conditions: List<DeadlineCondition>? = null,
    val legalRef: String,
    val penalty: String?,
    val verify: Boolean,
)
