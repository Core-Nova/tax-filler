// GENERATED from contracts/openapi/identity.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.identity

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `RegisterRequest` of contracts/openapi/identity.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class RegisterRequest(
    val email: String,
    val password: String,
    val acceptTerms: Boolean? = null,
    val channel: String? = null,
    val origin: SignupOrigin? = null,
    val displayName: String? = null,
    val newsConsent: Boolean? = null,
)
