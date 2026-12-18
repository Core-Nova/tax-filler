// GENERATED from contracts/openapi/compliance.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.compliance

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate

/** `AmlCheck` of contracts/openapi/compliance.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AmlCheck(
    val key: String,
    val done: Boolean,
    val doneAt: Instant? = null,
    val doneBy: String? = null,
    val evidenceDate: LocalDate? = null,
    val note: String? = null,
)
