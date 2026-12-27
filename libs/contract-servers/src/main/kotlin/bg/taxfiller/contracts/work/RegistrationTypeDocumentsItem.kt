// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `RegistrationTypeDocumentsItem` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class RegistrationTypeDocumentsItem(
    val name: RegistrationText,
    val docType: String? = null,
    val notarised: Boolean,
    val optional: Boolean,
)
