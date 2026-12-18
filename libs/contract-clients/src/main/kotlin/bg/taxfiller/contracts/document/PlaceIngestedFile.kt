// GENERATED from contracts/openapi/document.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.document

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `PlaceIngestedFile` of contracts/openapi/document.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PlaceIngestedFile(
    val firmId: UUID,
    val clientId: UUID,
    val entityId: UUID? = null,
)
