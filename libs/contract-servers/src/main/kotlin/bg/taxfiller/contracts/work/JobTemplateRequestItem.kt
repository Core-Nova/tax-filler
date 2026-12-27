// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `JobTemplateRequestItem` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class JobTemplateRequestItem(
    val title: String,
    val docType: String? = null,
    val kind: String? = null,
    val required: Boolean? = null,
    val note: String? = null,
)
