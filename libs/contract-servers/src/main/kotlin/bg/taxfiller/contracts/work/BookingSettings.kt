// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `BookingSettings` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class BookingSettings(
    val slotMinutes: Int,
    val bufferMinutes: Int,
    val horizonWeeks: Int,
    val noticeHours: Int,
    val cancelHours: Int,
)
