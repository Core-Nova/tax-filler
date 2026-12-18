// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `CalendarMeeting` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CalendarMeeting(
    val id: UUID,
    val organiserId: String,
    val clientId: UUID? = null,
    val title: String,
    val start: Instant,
    val end: Instant,
    val timeZone: String,
    val location: String? = null,
    val videoUrl: String? = null,
    val reminders: List<Int>,
    val status: String,
    val sequence: Int,
    val version: Int,
    val attendees: List<MeetingAttendee>,
    val myResponse: String? = null,
)
