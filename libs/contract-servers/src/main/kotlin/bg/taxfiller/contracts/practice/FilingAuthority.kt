// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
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
