// GENERATED from contracts/openapi/identity.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.identity

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `SelfSignup` of contracts/openapi/identity.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class SelfSignup(
    val signupId: UUID,
    val userId: UUID,
    val firmId: UUID,
    val email: String,
    val displayName: String?,
    val newsConsent: Boolean,
)
