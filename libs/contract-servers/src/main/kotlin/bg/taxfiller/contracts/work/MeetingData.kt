// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `MeetingData` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class MeetingData(
    val title: String,
    val clientId: UUID,
    val hostId: UUID? = null,
    val start: Instant,
    val end: Instant? = null,
    val place: String? = null,
    val slotId: UUID? = null,
    val notes: String? = null,
)
