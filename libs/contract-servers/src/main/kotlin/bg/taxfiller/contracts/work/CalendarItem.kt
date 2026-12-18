// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `CalendarItem` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CalendarItem(
    val layer: String,
    val id: String,
    val date: LocalDate,
    val endDate: LocalDate? = null,
    val start: Instant? = null,
    val end: Instant? = null,
    val timeZone: String? = null,
    val title: String? = null,
    val status: String? = null,
    val clientId: UUID? = null,
    val memberId: String? = null,
    val organiserId: String? = null,
    val response: String? = null,
    val hasVideo: Boolean? = null,
    val ruleKey: String? = null,
)
