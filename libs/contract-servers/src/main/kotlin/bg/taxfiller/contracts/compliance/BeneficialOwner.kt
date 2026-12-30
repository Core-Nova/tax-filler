// GENERATED from contracts/openapi/compliance.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.compliance

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `BeneficialOwner` of contracts/openapi/compliance.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class BeneficialOwner(
    val name: String,
    val identifier: String? = null,
    val birthDate: LocalDate? = null,
    val country: String? = null,
    val sharePercent: String,
    val control: String? = null,
    val id: UUID,
    val supersededAt: Instant? = null,
    val supersededBy: String? = null,
)
