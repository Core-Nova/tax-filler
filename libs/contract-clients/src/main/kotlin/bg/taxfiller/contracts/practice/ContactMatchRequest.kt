// GENERATED from contracts/openapi/practice.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `ContactMatchRequest` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ContactMatchRequest(
    val firmId: UUID,
    val email: String,
)
