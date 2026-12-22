// GENERATED from contracts/openapi/identity.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.identity

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `GiveFirmClientGrantRequest` of contracts/openapi/identity.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class GiveFirmClientGrantRequest(
    val firmId: UUID,
    val taxYear: Int,
    val country: String,
    val scopes: List<String>,
    val lastDay: LocalDate? = null,
)
