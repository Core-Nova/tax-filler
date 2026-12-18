// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant

/** `HistoryLine` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class HistoryLine(
    val at: Instant,
    val actorId: String,
    val kind: String,
    val from: String? = null,
    val to: String? = null,
    val changes: List<String>? = null,
    val note: String? = null,
)
