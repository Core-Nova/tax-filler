// GENERATED from contracts/openapi/identity.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.identity

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `InvitationCreate` of contracts/openapi/identity.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class InvitationCreate(
    val email: String,
    val scopes: List<String>,
    val taxYears: List<Int>,
    val countries: List<String>? = null,
    val lastDay: LocalDate,
)
