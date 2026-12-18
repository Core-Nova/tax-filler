// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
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
