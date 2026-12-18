// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `RenderedTemplate` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class RenderedTemplate(
    val kind: String,
    val subject: String? = null,
    val body: String? = null,
    val bodyHtml: String? = null,
    val title: String? = null,
    val items: List<String>,
    val missing: List<String>,
    val unknown: List<String>,
)
