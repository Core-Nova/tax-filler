// GENERATED from contracts/openapi/compliance.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.compliance

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `AmlRetention` of contracts/openapi/compliance.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AmlRetention(
    val baseUntil: LocalDate? = null,
    val countFrom: LocalDate? = null,
    val longerUntil: LocalDate? = null,
)
