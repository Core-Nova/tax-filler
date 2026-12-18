// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `MeetingBody` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class MeetingBody(
    val title: String,
    val start: Instant,
    val end: Instant,
    val timeZone: String? = null,
    val location: String? = null,
    val videoUrl: String? = null,
    val clientId: UUID? = null,
    val attendees: List<MeetingAttendeeRef>? = null,
    val reminders: List<Int>? = null,
)
