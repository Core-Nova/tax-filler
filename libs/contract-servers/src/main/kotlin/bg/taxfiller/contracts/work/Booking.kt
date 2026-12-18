// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `Booking` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Booking(
    val id: UUID,
    val meetingId: UUID,
    val clientId: UUID,
    val memberId: String,
    val start: Instant,
    val end: Instant,
    val timeZone: String,
    val status: String,
    val changeUntil: Instant,
    val canChange: Boolean,
)
