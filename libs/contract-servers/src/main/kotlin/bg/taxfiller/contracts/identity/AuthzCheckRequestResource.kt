// GENERATED from contracts/openapi/identity.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.identity

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `AuthzCheckRequestResource` of contracts/openapi/identity.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AuthzCheckRequestResource(
    val type: String,
    val id: String,
    val owner: String? = null,
    val taxYear: Int? = null,
    val country: String? = null,
    val locked: Boolean? = null,
)
