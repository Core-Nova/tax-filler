// GENERATED from contracts/openapi/insights.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.insights

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `TodayMeeting` of contracts/openapi/insights.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class TodayMeeting(
    val meetingId: UUID,
    val clientId: UUID? = null,
    val start: Instant,
    val end: Instant? = null,
    val status: String,
)
