// GENERATED from contracts/openapi/practice.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `FilingAuthority` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FilingAuthority(
    val entityId: UUID,
    val authority: String,
    val asOf: LocalDate,
    val filers: List<FilingAuthorityFilersItem>,
    val firmPower: FilingAuthorityFirmPower? = null,
)
