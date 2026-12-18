// GENERATED from contracts/openapi/filing.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant

/** `ComputationResponse` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ComputationResponse(
    val caseVersion: Int,
    val rulePackVersion: String,
    val rulePackChecksum: String? = null,
    val computedAt: Instant,
    val computation: Map<String, Any?>,
    val pinnedPackVersion: String? = null,
    val packNotice: String? = null,
)
