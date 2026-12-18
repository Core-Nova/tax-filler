// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `Timer` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Timer(
    val jobId: UUID? = null,
    val taskId: UUID? = null,
    val clientId: UUID? = null,
    val billable: Boolean,
    val paused: Boolean,
    val startedAt: Instant,
    val elapsedSeconds: Long,
)
