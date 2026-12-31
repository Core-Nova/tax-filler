// GENERATED from contracts/openapi/identity.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.identity

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `FirmCreate` of contracts/openapi/identity.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FirmCreate(
    val name: String,
    val defaultLanguage: String? = null,
    val timezone: String? = null,
    val mailDomain: String? = null,
    val acceptances: List<AcceptedDocument>,
)
