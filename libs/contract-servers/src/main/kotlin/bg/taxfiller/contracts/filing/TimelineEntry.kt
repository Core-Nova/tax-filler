// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant

/** `TimelineEntry` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class TimelineEntry(
    val seq: Int,
    val kind: String,
    val at: Instant,
    val caseVersion: Int? = null,
    val subject: String? = null,
    val actorRole: String,
    val statusFrom: String? = null,
    val statusTo: String? = null,
)
