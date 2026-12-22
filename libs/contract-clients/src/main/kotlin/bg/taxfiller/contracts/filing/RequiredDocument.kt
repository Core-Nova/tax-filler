// GENERATED from contracts/openapi/filing.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `RequiredDocument` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class RequiredDocument(
    val docType: String,
    val required: Boolean,
    val count: Int? = null,
    val title: Map<String, String>? = null,
    val help: Map<String, String>? = null,
    val because: List<String>,
    val repeatable: Boolean? = null,
    val labelField: String? = null,
)
