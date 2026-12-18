// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate

/** `Jurisdiction` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Jurisdiction(
    val country: String,
    val taxYear: Int,
    val packVersion: String,
    val packChecksum: String,
    val status: String,
    val currency: String,
    val languages: List<String>,
    val filingDeadline: LocalDate?,
    val opensAt: Instant?,
    val closesAt: Instant?,
)
