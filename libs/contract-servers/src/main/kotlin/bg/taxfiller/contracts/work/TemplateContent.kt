// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `TemplateContent` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class TemplateContent(
    val subject: String? = null,
    val body: String? = null,
    val title: String? = null,
    val dueInDays: Int? = null,
    val items: List<TemplateItem>? = null,
)
