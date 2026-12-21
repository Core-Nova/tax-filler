// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `FirmClientCaseRequest` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FirmClientCaseRequest(
    val taxYear: Int,
    val country: String,
    val firmId: UUID,
    val clientId: UUID,
)
