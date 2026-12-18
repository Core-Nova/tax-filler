// GENERATED from contracts/openapi/conversation.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.conversation

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `TemplateData` of contracts/openapi/conversation.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class TemplateData(
    val kind: String,
    val category: String? = null,
    val name: String,
    val subject: String? = null,
    val body: String,
    val language: String? = null,
    val variables: List<String>? = null,
)
