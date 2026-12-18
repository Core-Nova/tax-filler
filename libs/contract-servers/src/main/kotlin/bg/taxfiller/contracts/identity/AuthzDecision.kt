// GENERATED from contracts/openapi/identity.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.identity

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `AuthzDecision` of contracts/openapi/identity.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AuthzDecision(
    val decision: String,
    val relationship: String? = null,
    val bundle: String? = null,
    val needsSecondApprover: Boolean,
    val reason: String? = null,
)
