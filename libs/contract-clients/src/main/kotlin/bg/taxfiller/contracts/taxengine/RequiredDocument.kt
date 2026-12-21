// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `RequiredDocument` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class RequiredDocument(
    val docType: String,
    val required: Boolean,
    val count: Int? = null,
    val title: Map<String, String>,
    val help: Map<String, String>,
    val because: List<String>,
    val repeatable: Boolean? = null,
    val labelField: String? = null,
    val satisfiedBy: List<String>? = null,
    val why: Map<String, String>? = null,
    val where: Map<String, String>? = null,
    val availableFrom: LocalDate? = null,
    val portalKind: String? = null,
)
